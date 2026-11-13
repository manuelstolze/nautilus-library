import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  ALLOWED_FIELDS,
  ENTRY_STATUSES,
  ENTRY_TYPES,
  SECTIONS,
  checkIdForm,
  scalar,
  stringList,
  type Entry,
  type Frontmatter,
} from "../src/domain/entry.ts";
import { LibraryIndex, type Snapshot } from "../src/domain/library.ts";
import { markdownStructure, readFrontmatter } from "../src/domain/markdown.ts";
import { filterEntry, staleEntries, subtractMonths } from "../src/domain/queries.ts";
import { validDate, validateLibrary } from "../src/domain/validation.ts";

function makeEntry(
  id: string,
  frontmatter: Frontmatter = { type: "reference", summary: `${id} summary`, status: "draft" },
  body = "# Title\n\n## Facts\nText.\n\n## Source\nText.",
  file = `data/entries/${id}.md`,
  raw = `---\ntype: reference\nsummary: ${id} summary\nstatus: draft\n---\n\n${body}`,
): Entry {
  const parsed = readFrontmatter(raw, file, []);
  const structure = markdownStructure(parsed.body);
  return { id, file, raw, ...parsed, ...structure, frontmatter };
}

function snapshot(entries: Entry[], options: Partial<Snapshot> = {}): Snapshot {
  return {
    entries,
    tags: new Set(["setup"]),
    loadErrors: [],
    hasData: true,
    hasGit: true,
    ...options,
  };
}

describe("domain entries and parsing", () => {
  test("keeps the approved entry types, statuses, fields, and sections", () => {
    assert.deepEqual([...ENTRY_TYPES], ["concept", "how-to", "spike", "reference", "troubleshooting"]);
    assert.deepEqual([...ENTRY_STATUSES], ["draft", "approved", "archived"]);
    assert.ok(ALLOWED_FIELDS.has("replaced-by"));
    assert.deepEqual(SECTIONS, {
      concept: ["What it is", "How it works", "Related"],
      "how-to": ["Goal", "Prerequisites", "Steps", "Check"],
      spike: ["Question", "Answer", "Evidence", "Limits"],
      reference: ["Facts", "Source"],
      troubleshooting: ["Symptom", "Cause", "Fix"],
    });
  });

  test("reports missing frontmatter markers and invalid lines", () => {
    const missingOpening: string[] = [];
    assert.deepEqual(readFrontmatter("# No frontmatter", "entry.md", missingOpening), {
      frontmatter: {},
      frontmatterRaw: "",
      body: "# No frontmatter",
    });
    assert.deepEqual(missingOpening, ["entry.md: frontmatter must start with ---"]);

    const missingClosing: string[] = [];
    readFrontmatter("---\ntype: concept\n# body", "entry.md", missingClosing);
    assert.deepEqual(missingClosing, ["entry.md: frontmatter is missing its closing ---"]);

    const invalidLines: string[] = [];
    readFrontmatter("---\ninvalid\n: empty key\n---\n", "entry.md", invalidLines);
    assert.deepEqual(invalidLines, [
      "entry.md: invalid frontmatter line 2",
      "entry.md: invalid frontmatter line 3",
    ]);
  });

  test("reports duplicate frontmatter fields and parses list fields", () => {
    const errors: string[] = [];
    const parsed = readFrontmatter(
      "---\ntype: concept\ntype: reference\ntags: setup, testing,\n---\nbody",
      "entry.md",
      errors,
    );
    assert.deepEqual(errors, ['entry.md: duplicate frontmatter field "type"']);
    assert.deepEqual(parsed.frontmatter, { type: "concept", tags: ["setup", "testing"] });
    assert.equal(scalar(parsed.frontmatter, "type"), "concept");
    assert.deepEqual(stringList(parsed.frontmatter, "tags"), ["setup", "testing"]);
    assert.deepEqual(stringList(parsed.frontmatter, "missing"), []);
  });

  test("reads titles and sections but ignores headings inside code fences", () => {
    const markdown = [
      "# A title",
      "",
      "## First",
      "first content",
      "```md",
      "# Not a title",
      "## Not a section",
      "```",
      "~~~md",
      "## Also not a section",
      "~~~",
      "## Second",
      "second content",
    ].join("\n");
    assert.deepEqual(markdownStructure(markdown), {
      title: "A title",
      sections: [
        { name: "First", content: "## First\nfirst content\n```md\n# Not a title\n## Not a section\n```\n~~~md\n## Also not a section\n~~~" },
        { name: "Second", content: "## Second\nsecond content" },
      ],
    });
  });

  test("checks entry ID form", () => {
    const errors: string[] = [];
    checkIdForm("data/entries/Bad_ID.md", "ID", "Bad_ID", errors);
    checkIdForm("data/entries/good-id.md", "ID", "good-id", errors);
    assert.deepEqual(errors, ['data/entries/Bad_ID.md: ID "Bad_ID" is not lowercase kebab-case']);
  });

  test("indexes the first entry for each ID", () => {
    const first = makeEntry("same");
    const second = makeEntry("same", { type: "concept", summary: "second", status: "draft" });
    const index = new LibraryIndex([first, second]);
    assert.equal(index.get("same"), first);
    assert.equal(index.get("missing"), undefined);
  });
});

describe("domain validation", () => {
  test("reports validation errors, link facts, and long-entry warnings once", () => {
    const brokenBody = "[Missing](missing.md) [Present](present.md) [Outside](../../../outside.md)";
    const brokenRaw = `---\n---\n\n${brokenBody}\n${"line\n".repeat(150)}`;
    const longLineCount = brokenRaw.split("\n").length - (brokenRaw.endsWith("\n") ? 1 : 0);
    const broken = makeEntry(
      "broken",
      {
        type: "unknown",
        summary: " ",
        status: "paused",
        systems: ["Bad ID"],
        repositories: ["bad_id"],
        externals: ["UPPER"],
        tags: ["missing"],
        "replaced-by": "missing-entry",
        extra: "value",
      },
      brokenBody,
      "data/entries/broken.md",
      brokenRaw,
    );
    const repeatedLong = { ...broken };
    const badSections = makeEntry(
      "sections",
      { type: "concept", summary: "Sections", status: "draft" },
      "## Unknown\ntext\n\n## Unknown\nagain",
      "data/entries/sections.md",
      "---\n---\n\n## Unknown\ntext\n\n## Unknown\nagain",
    );
    const unreviewed = makeEntry("unreviewed", { type: "reference", summary: "Needs review", status: "approved" });
    const missing = makeEntry("missing", {}, "No title", "data/entries/missing.md", "---\n---\n\nNo title");
    const checked = validateLibrary(
      snapshot([broken, repeatedLong, badSections, unreviewed, missing], { loadErrors: ["load error", "load error"] }),
      (_entry, target) => target === "missing.md"
        ? { insideEntries: true, exists: false }
        : target === "present.md"
          ? { insideEntries: true, exists: true }
          : { insideEntries: false, exists: false },
    );

    assert.deepEqual(checked.errors, [
      "load error",
      'data/entries/broken.md: unknown frontmatter field "extra"',
      'data/entries/broken.md: invalid type "unknown"',
      "data/entries/broken.md: summary must not be empty",
      'data/entries/broken.md: invalid status "paused"',
      "data/entries/broken.md: missing title as the first heading",
      'data/entries/broken.md: system ID "Bad ID" is not lowercase kebab-case',
      'data/entries/broken.md: repository ID "bad_id" is not lowercase kebab-case',
      'data/entries/broken.md: external ID "UPPER" is not lowercase kebab-case',
      'data/entries/broken.md: tag "missing" is not defined in data/tags.toml',
      'data/entries/broken.md: replaced-by "missing-entry" does not name an entry',
      "data/entries/broken.md: replaced-by is only allowed on archived entries",
      'data/entries/broken.md: relative entry link "missing.md" does not exist',
      "data/entries/sections.md: missing title as the first heading",
      'data/entries/sections.md: missing section "What it is"',
      'data/entries/sections.md: missing section "How it works"',
      'data/entries/sections.md: missing section "Related"',
      'data/entries/sections.md: unknown section "Unknown"',
      'data/entries/sections.md: duplicate section "Unknown"',
      "data/entries/unreviewed.md: reviewed is required for approved entries",
      'data/entries/missing.md: missing required frontmatter field "type"',
      'data/entries/missing.md: missing required frontmatter field "summary"',
      'data/entries/missing.md: missing required frontmatter field "status"',
      "data/entries/missing.md: missing title as the first heading",
    ]);
    assert.deepEqual(checked.warnings, [
      `data/entries/broken.md: entry has ${longLineCount} lines; keep entries under about 150 lines`,
    ]);
  });

  test("requires a nameable replacement and allows one only on an archived entry", () => {
    const archived = makeEntry("old", {
      type: "reference",
      summary: "Old entry",
      status: "archived",
      "replaced-by": "new",
    });
    const current = makeEntry("new");
    const emptyReplacement = makeEntry("empty", {
      type: "reference",
      summary: "Empty replacement",
      status: "draft",
      "replaced-by": "",
    });
    const checked = validateLibrary(snapshot([archived, current, emptyReplacement]), () => ({ insideEntries: false, exists: false }));
    assert.deepEqual(checked.errors, [
      'data/entries/empty.md: replaced-by "" does not name an entry',
      "data/entries/empty.md: replaced-by is only allowed on archived entries",
    ]);
  });

  test("warns when data is missing or has no Git repository", () => {
    assert.deepEqual(validateLibrary(snapshot([], { hasData: false, hasGit: false }), () => ({ insideEntries: false, exists: false })), {
      errors: [],
      warnings: ["data/ not found; the Library has no data. Set it up with: npm run library -- init"],
    });
    assert.deepEqual(validateLibrary(snapshot([], { hasGit: false }), () => ({ insideEntries: false, exists: false })), {
      errors: [],
      warnings: ["data/ is not a Git repository; approvals cannot be committed. Set it up with: npm run library -- init"],
    });
  });

  test("validates calendar dates", () => {
    assert.equal(validDate("2024-02-29"), true);
    assert.equal(validDate("2023-02-29"), false);
    assert.equal(validDate("2026-13-01"), false);
    assert.equal(validDate("2026-01-1"), false);
  });
});

describe("domain queries", () => {
  test("applies every find filter and hides archived entries by default", () => {
    const entry = makeEntry("alpha", {
      type: "concept",
      summary: "Alpha summary",
      status: "draft",
      systems: ["platform"],
      repositories: ["client-lib"],
      externals: ["identity-provider"],
      tags: ["setup"],
    }, "# Alpha title\n\n## What it is\nText.");
    const archived = makeEntry("old", { type: "reference", summary: "Old", status: "archived" });
    const filters = [
      { type: "concept" },
      { system: "platform" },
      { repo: "client-lib" },
      { external: "identity-provider" },
      { tag: "setup" },
      { status: "draft" },
      { text: "alpha title" },
      { text: "alpha summary" },
      { text: "alpha" },
    ];
    for (const filter of filters) assert.equal(filterEntry(entry, { command: "find", all: false, ...filter }), true);
    assert.equal(filterEntry(entry, { command: "find", all: false, type: "reference" }), false);
    assert.equal(filterEntry(archived, { command: "find", all: false }), false);
    assert.equal(filterEntry(archived, { command: "find", all: true }), true);
  });

  test("subtracts months across year and month ends", () => {
    assert.equal(subtractMonths(new Date("2026-03-31T12:00:00.000Z"), 1), "2026-02-28");
    assert.equal(subtractMonths(new Date("2024-03-31T12:00:00.000Z"), 1), "2024-02-29");
    assert.equal(subtractMonths(new Date("2026-01-31T12:00:00.000Z"), 1), "2025-12-31");
    assert.equal(subtractMonths(new Date("2026-01-31T12:00:00.000Z"), 2), "2025-11-30");
  });

  test("returns only approved entries older than the cutoff", () => {
    const old = makeEntry("old", { type: "reference", summary: "Old", status: "approved", reviewed: "2025-12-30" });
    const boundary = makeEntry("boundary", { type: "reference", summary: "Boundary", status: "approved", reviewed: "2025-12-31" });
    const draft = makeEntry("draft", { type: "reference", summary: "Draft", status: "draft", reviewed: "2025-01-01" });
    assert.deepEqual(staleEntries([old, boundary, draft], 3, new Date("2026-03-31T12:00:00.000Z")), [old]);
  });
});
