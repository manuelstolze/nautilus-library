import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  ALLOWED_FIELDS,
  ENTRY_STATUSES,
  ENTRY_TYPES,
  LIST_FIELDS,
  NEVER_STALE_TYPES,
  SECTIONS,
  TYPE_ONLY_FIELDS,
  TYPE_REQUIRED_FIELDS,
  checkIdForm,
  compactEntry,
  scalar,
  summaryOf,
  stringList,
  type Entry,
  type Frontmatter,
} from "../src/domain/entry.ts";
import { LibraryIndex, type ShelfSnapshot, type Snapshot } from "../src/domain/library.ts";
import { markdownStructure, readFrontmatter } from "../src/domain/markdown.ts";
import { filterEntry, staleEntries, subtractMonths } from "../src/domain/queries.ts";
import { hasFencedBlock, validDate, validateLibrary } from "../src/domain/validation.ts";

function makeEntry(
  id: string,
  frontmatter: Frontmatter = { type: "reference", summary: `${id} summary`, status: "draft" },
  body = "# Title\n\n## Facts\nText.\n\n## Source\nText.",
  file = `work/entries/${id}.md`,
  raw = `---\ntype: reference\nsummary: ${id} summary\nstatus: draft\n---\n\n${body}`,
): Entry {
  const parsed = readFrontmatter(raw, file, []);
  const structure = markdownStructure(parsed.body);
  return { shelf: "work", id, file, raw, ...parsed, ...structure, frontmatter };
}

function snapshot(
  entries: Entry[],
  options: { loadErrors?: string[]; status?: ShelfSnapshot["status"] } = {},
): Snapshot {
  const byShelf = new Map<string, Entry[]>();
  for (const entry of entries) byShelf.set(entry.shelf, [...(byShelf.get(entry.shelf) ?? []), entry]);
  return {
    shelves: [...byShelf].map(([name, shelfEntries]) => ({
      name,
      status: options.status ?? "ok",
      entries: shelfEntries,
      tags: new Set(["setup"]),
      loadErrors: options.loadErrors ?? [],
    })),
  };
}

describe("domain entries and parsing", () => {
  test("keeps the approved entry types, statuses, fields, and sections", () => {
    assert.deepEqual(
      [...ENTRY_TYPES],
      ["concept", "how-to", "spike", "reference", "troubleshooting", "contact", "meeting", "snippet"],
    );
    assert.deepEqual([...ENTRY_STATUSES], ["draft", "approved", "archived"]);
    assert.ok(ALLOWED_FIELDS.has("replaced-by"));
    for (const field of ["contacts", "attendees", "date", "created", "origin"]) assert.ok(ALLOWED_FIELDS.has(field));
    assert.ok(LIST_FIELDS.has("contacts"));
    assert.ok(LIST_FIELDS.has("attendees"));
    assert.equal(LIST_FIELDS.has("date"), false);
    assert.deepEqual(SECTIONS, {
      concept: ["What it is", "How it works", "Related"],
      "how-to": ["Goal", "Prerequisites", "Steps", "Check"],
      spike: ["Question", "Answer", "Evidence", "Limits"],
      reference: ["Facts", "Source"],
      troubleshooting: ["Symptom", "Cause", "Fix"],
      contact: ["Role", "Reach", "Ask about"],
      meeting: ["Topics", "Decisions", "Actions"],
      snippet: ["Purpose", "Code", "Notes"],
    });
    assert.deepEqual(TYPE_ONLY_FIELDS, { date: ["meeting"], attendees: ["meeting"] });
    assert.deepEqual(TYPE_REQUIRED_FIELDS, { meeting: ["date"] });
    assert.deepEqual([...NEVER_STALE_TYPES], ["meeting"]);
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
    assert.deepEqual(invalidLines, ["entry.md: invalid frontmatter line 2", "entry.md: invalid frontmatter line 3"]);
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
        {
          name: "First",
          content:
            "## First\nfirst content\n```md\n# Not a title\n## Not a section\n```\n~~~md\n## Also not a section\n~~~",
        },
        { name: "Second", content: "## Second\nsecond content" },
      ],
    });
  });

  test("checks entry ID form", () => {
    const errors: string[] = [];
    checkIdForm("work/entries/Bad_ID.md", "ID", "Bad_ID", errors);
    checkIdForm("work/entries/good-id.md", "ID", "good-id", errors);
    assert.deepEqual(errors, ['work/entries/Bad_ID.md: ID "Bad_ID" is not lowercase kebab-case']);
  });

  test("resolves bare and qualified IDs across shelves", () => {
    const work = makeEntry("same");
    const privateEntry = { ...makeEntry("same"), shelf: "private" };
    const index = new LibraryIndex([work, privateEntry]);
    assert.deepEqual(index.resolve("same"), [work, privateEntry]);
    assert.deepEqual(index.resolve("private/same"), [privateEntry]);
    assert.deepEqual(index.resolve("unknown/same"), []);
    assert.deepEqual(index.resolve("missing"), []);
  });

  test("summarizes entries with a shelf and prints qualified IDs", () => {
    const entry = makeEntry("same");
    assert.deepEqual(summaryOf(entry), {
      id: "same",
      shelf: "work",
      type: "reference",
      status: "draft",
      summary: "same summary",
      title: "Title",
      created: null,
      origin: null,
    });
    assert.match(compactEntry(entry), /^work\/same · /);
  });

  test("summarizes the creation date and origin of an entry that has them", () => {
    const entry = makeEntry("dated", {
      type: "reference",
      summary: "dated summary",
      status: "draft",
      created: "2026-03-20",
      origin: "agent",
    });
    assert.equal(summaryOf(entry).created, "2026-03-20");
    assert.equal(summaryOf(entry).origin, "agent");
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
      "work/entries/broken.md",
      brokenRaw,
    );
    const repeatedLong = { ...broken };
    const badSections = makeEntry(
      "sections",
      { type: "concept", summary: "Sections", status: "draft" },
      "## Unknown\ntext\n\n## Unknown\nagain",
      "work/entries/sections.md",
      "---\n---\n\n## Unknown\ntext\n\n## Unknown\nagain",
    );
    const unreviewed = makeEntry("unreviewed", { type: "reference", summary: "Needs review", status: "approved" });
    const missing = makeEntry("missing", {}, "No title", "work/entries/missing.md", "---\n---\n\nNo title");
    const checked = validateLibrary(
      snapshot([broken, repeatedLong, badSections, unreviewed, missing], { loadErrors: ["load error", "load error"] }),
      (_entry, target) =>
        target === "missing.md"
          ? { insideEntries: true, exists: false }
          : target === "present.md"
            ? { insideEntries: true, exists: true }
            : { insideEntries: false, exists: false },
    );

    assert.deepEqual(checked.errors, [
      "load error",
      'work/broken: unknown frontmatter field "extra"',
      'work/broken: invalid type "unknown"',
      "work/broken: summary must not be empty",
      'work/broken: invalid status "paused"',
      "work/broken: missing title as the first heading",
      'work/broken: system ID "Bad ID" is not lowercase kebab-case',
      'work/broken: repository ID "bad_id" is not lowercase kebab-case',
      'work/broken: external ID "UPPER" is not lowercase kebab-case',
      'work/broken: tag "missing" is not defined on shelf work',
      'work/broken: replaced-by "missing-entry" does not name an entry',
      "work/broken: replaced-by is only allowed on archived entries",
      "work/broken: relative entry link does not exist",
      "work/sections: missing title as the first heading",
      'work/sections: missing section "What it is"',
      'work/sections: missing section "How it works"',
      'work/sections: missing section "Related"',
      'work/sections: unknown section "Unknown"',
      'work/sections: duplicate section "Unknown"',
      "work/unreviewed: reviewed is required for approved entries",
      'work/missing: missing required frontmatter field "type"',
      'work/missing: missing required frontmatter field "summary"',
      'work/missing: missing required frontmatter field "status"',
      "work/missing: missing title as the first heading",
    ]);
    assert.deepEqual(checked.warnings, [
      `work/broken: entry has ${longLineCount} lines; keep entries under about 150 lines`,
    ]);
  });

  test("allows optional metadata and rejects invalid created dates and origins", () => {
    const valid = makeEntry("valid", {
      type: "reference",
      summary: "Valid metadata",
      status: "draft",
      created: "2026-02-28",
      origin: "agent",
    });
    const existing = makeEntry("existing");
    const invalid = makeEntry("invalid", {
      type: "reference",
      summary: "Invalid metadata",
      status: "draft",
      created: "17.11.2026",
      origin: "owner",
    });
    const checked = validateLibrary(snapshot([valid, existing, invalid]), () => ({
      insideEntries: false,
      exists: false,
    }));
    assert.deepEqual(checked.errors, [
      'work/invalid: created "17.11.2026" is not a YYYY-MM-DD date',
      'work/invalid: origin must be "agent"',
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
    const checked = validateLibrary(snapshot([archived, current, emptyReplacement]), () => ({
      insideEntries: false,
      exists: false,
    }));
    assert.deepEqual(checked.errors, [
      'work/empty: replaced-by "" does not name an entry',
      "work/empty: replaced-by is only allowed on archived entries",
    ]);
  });

  test("warns when there are no shelves", () => {
    assert.deepEqual(
      validateLibrary(snapshot([]), () => ({ insideEntries: false, exists: false })),
      {
        errors: [],
        warnings: ["no shelves; create one with `library shelf create <name> --path <path> --remote <url>`"],
      },
    );
  });

  test("checks tags and entry links within each shelf", () => {
    const workEntry = makeEntry(
      "cross-link",
      { type: "reference", summary: "Work", status: "draft", tags: ["private-only"] },
      "# Work\n\n## Facts\n[Private](private.md)\n\n## Source\nText.",
    );
    const privateEntry = { ...makeEntry("private"), shelf: "private", file: "private/entries/private.md" };
    const checked = validateLibrary(
      {
        shelves: [
          { name: "work", status: "ok", entries: [workEntry], tags: new Set(["setup"]), loadErrors: [] },
          { name: "private", status: "ok", entries: [privateEntry], tags: new Set(["private-only"]), loadErrors: [] },
        ],
      },
      (_entry, target) =>
        target === "private.md"
          ? { insideEntries: true, exists: true, targetShelf: "private" }
          : { insideEntries: false, exists: false },
    );

    assert.ok(checked.errors.includes('work/cross-link: tag "private-only" is not defined on shelf work'));
    assert.ok(checked.errors.includes("work/cross-link: relative entry link points to shelf private"));
    assert.ok(checked.errors.every((message) => !message.includes("/tmp/") && !message.includes("/Users/")));
  });

  test("reports missing and non-Git shelves without their paths", () => {
    const checked = validateLibrary(
      {
        shelves: [
          { name: "work", status: "missing", entries: [], tags: new Set(), loadErrors: [] },
          { name: "private", status: "not-git", entries: [], tags: new Set(), loadErrors: [] },
        ],
      },
      () => ({ insideEntries: false, exists: false }),
    );
    assert.deepEqual(checked.errors, ["work: shelf is missing", "private: shelf is not a Git repository"]);
    assert.deepEqual(checked.warnings, []);
  });

  test("validates calendar dates", () => {
    assert.equal(validDate("2024-02-29"), true);
    assert.equal(validDate("2023-02-29"), false);
    assert.equal(validDate("2026-13-01"), false);
    assert.equal(validDate("2026-01-1"), false);
  });
});

const CONTACT_BODY = "# Jane Doe\n\n## Role\nPlatform lead.\n\n## Reach\nTeam chat.\n\n## Ask about\nDeploys.";
const MEETING_BODY =
  "# Platform sync\n\n## Topics\nDeploys.\n\n## Decisions\nShip weekly.\n\n## Actions\nJane writes the runbook.";
const SNIPPET_BODY =
  "# List open ports\n\n## Purpose\nShow listening ports.\n\n## Code\n```bash\nss -tlnp\n```\n\n## Notes\nNeeds root for process names.";

function contactEntry(id = "jane-doe", fields: Frontmatter = {}): Entry {
  return makeEntry(id, { type: "contact", summary: "Platform lead.", status: "draft", ...fields }, CONTACT_BODY);
}

function meetingEntry(id = "platform-sync", fields: Frontmatter = {}, body = MEETING_BODY): Entry {
  return makeEntry(
    id,
    { type: "meeting", summary: "Weekly platform sync.", status: "draft", date: "2026-11-16", ...fields },
    body,
  );
}

function snippetEntry(id = "list-ports", fields: Frontmatter = {}, body = SNIPPET_BODY): Entry {
  return makeEntry(id, { type: "snippet", summary: "Lists listening ports.", status: "draft", ...fields }, body);
}

function check(...entries: Entry[]): string[] {
  return validateLibrary(snapshot(entries), () => ({ insideEntries: false, exists: false })).errors;
}

describe("contact, meeting, and snippet entries", () => {
  test("accepts a valid entry of each new type", () => {
    assert.deepEqual(check(contactEntry(), meetingEntry(), snippetEntry()), []);
  });

  test("reports a missing or unknown section like the existing types", () => {
    const meeting = meetingEntry(
      "no-actions",
      {},
      MEETING_BODY.replace(/\n\n## Actions[\s\S]*$/, "\n\n## Minutes\nText."),
    );
    const contact = makeEntry(
      "no-reach",
      { type: "contact", summary: "Someone.", status: "draft" },
      CONTACT_BODY.replace("## Reach", "## Phone"),
    );
    assert.deepEqual(check(meeting, contact), [
      'work/no-actions: missing section "Actions"',
      'work/no-actions: unknown section "Minutes"',
      'work/no-reach: missing section "Reach"',
      'work/no-reach: unknown section "Phone"',
    ]);
  });
});

describe("meeting fields and snippet code", () => {
  test("requires a calendar date on every meeting", () => {
    const missing = makeEntry("no-date", { type: "meeting", summary: "Sync.", status: "draft" }, MEETING_BODY);
    assert.deepEqual(
      check(
        missing,
        meetingEntry("dotted", { date: "16.11.2026" }),
        meetingEntry("impossible", { date: "2026-02-30" }),
      ),
      [
        'work/no-date: missing required frontmatter field "date"',
        'work/dotted: date "16.11.2026" is not a YYYY-MM-DD date',
        'work/impossible: date "2026-02-30" is not a YYYY-MM-DD date',
      ],
    );
  });

  test("allows attendees on a meeting and refuses date and attendees on other types", () => {
    assert.deepEqual(check(meetingEntry("with-attendees", { attendees: ["Max Mustermann", "Erika Muster"] })), []);
    const howTo = makeEntry(
      "node-setup",
      {
        type: "how-to",
        summary: "Set up Node.",
        status: "draft",
        date: "2026-11-16",
        attendees: ["Max Mustermann"],
      },
      "# Set up Node\n\n## Goal\nx\n\n## Prerequisites\nx\n\n## Steps\nx\n\n## Check\nx",
    );
    assert.deepEqual(check(howTo), [
      "work/node-setup: date is only allowed on meeting entries",
      "work/node-setup: attendees is only allowed on meeting entries",
    ]);
  });

  test("requires a fenced code block in a snippet's Code section", () => {
    const noFence = snippetEntry("no-fence", {}, SNIPPET_BODY.replace("```bash\nss -tlnp\n```", "Run ss -tlnp."));
    const indented = snippetEntry("indented", {}, SNIPPET_BODY.replace("```bash\nss -tlnp\n```", "    ss -tlnp"));
    const fenceInNotes = snippetEntry(
      "fence-in-notes",
      {},
      SNIPPET_BODY.replace("```bash\nss -tlnp\n```", "Run it.").replace(
        "Needs root for process names.",
        "```\nss -tlnp\n```",
      ),
    );
    const tilde = snippetEntry("tilde", {}, SNIPPET_BODY.replace("```bash\nss -tlnp\n```", "~~~bash\nss -tlnp\n~~~"));
    assert.deepEqual(check(noFence, indented, fenceInNotes, tilde, snippetEntry()), [
      'work/no-fence: section "Code" has no fenced code block',
      'work/indented: section "Code" has no fenced code block',
      'work/fence-in-notes: section "Code" has no fenced code block',
    ]);
  });

  test("finds fenced code blocks", () => {
    assert.equal(hasFencedBlock("## Code\n```bash\nls\n```"), true);
    assert.equal(hasFencedBlock("## Code\n~~~\nls\n~~~"), true);
    assert.equal(hasFencedBlock("## Code\n````md\n```\nnested\n```\n````"), true);
    assert.equal(hasFencedBlock("## Code\n```bash\nls"), false);
    assert.equal(hasFencedBlock("## Code\n```\nls\n~~~"), false);
    assert.equal(hasFencedBlock("## Code\n    ls -la"), false);
    assert.equal(hasFencedBlock("## Code\n```js```\nls\n```"), false);
    assert.equal(hasFencedBlock("## Code\nUse `ls`."), false);
  });

  test("keeps a nested fence and its headings inside the Code section", () => {
    const body = SNIPPET_BODY.replace("```bash\nss -tlnp\n```", "````md\n## Usage\n```bash\nls\n```\n````");
    assert.deepEqual(
      markdownStructure(body).sections.map((section) => section.name),
      ["Purpose", "Code", "Notes"],
    );
    assert.deepEqual(check(snippetEntry("nested", {}, body)), []);
  });
});

describe("contacts field", () => {
  const troubleshooting = (contacts?: string[]): Entry =>
    makeEntry(
      "login-fails",
      { type: "troubleshooting", summary: "Login fails.", status: "draft", ...(contacts ? { contacts } : {}) },
      "# Login fails\n\n## Symptom\nx\n\n## Cause\nx\n\n## Fix\nx",
    );
  const onShelf = (shelf: string, entry: Entry): Entry => ({
    ...entry,
    shelf,
    file: `${shelf}/entries/${entry.id}.md`,
  });

  test("passes when every ID names a contact on the same shelf", () => {
    assert.deepEqual(check(troubleshooting(["jane-doe"]), contactEntry()), []);
    assert.deepEqual(
      check(meetingEntry("sync", { contacts: ["jane-doe", "max-muster"] }), contactEntry(), contactEntry("max-muster")),
      [],
    );
    assert.deepEqual(check(troubleshooting()), []);
  });

  test("reports a missing ID, a contact on another shelf only, a non-contact, and a bad form", () => {
    const missing = check(troubleshooting(["jane-doe"]));
    assert.deepEqual(missing, ['work/login-fails: contact "jane-doe" does not name an entry on shelf "work"']);

    const otherShelf = validateLibrary(
      snapshot([troubleshooting(["jane-doe"]), onShelf("private", contactEntry())]),
      () => ({ insideEntries: false, exists: false }),
    ).errors;
    assert.deepEqual(otherShelf, ['work/login-fails: contact "jane-doe" does not name an entry on shelf "work"']);

    const howTo = makeEntry(
      "jane-doe",
      { type: "how-to", summary: "Not a person.", status: "draft" },
      "# Jane Doe\n\n## Goal\nx\n\n## Prerequisites\nx\n\n## Steps\nx\n\n## Check\nx",
    );
    assert.deepEqual(check(troubleshooting(["jane-doe"]), howTo), [
      'work/login-fails: contact "jane-doe" is a how-to entry, not a contact',
    ]);

    assert.deepEqual(check(troubleshooting(["Jane Doe"]), contactEntry()), [
      'work/login-fails: contact ID "Jane Doe" is not lowercase kebab-case',
    ]);
  });
});

describe("domain queries", () => {
  test("applies every find filter and hides archived entries by default", () => {
    const entry = makeEntry(
      "alpha",
      {
        type: "concept",
        summary: "Alpha summary",
        status: "draft",
        systems: ["platform"],
        repositories: ["client-lib"],
        externals: ["identity-provider"],
        tags: ["setup"],
      },
      "# Alpha title\n\n## What it is\nText.",
    );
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

  test("matches every word of the text in any order", () => {
    const entry = makeEntry(
      "herdr-worktree",
      { type: "how-to", summary: "Uses the Bridge.", status: "draft" },
      "# Delegate a task\n\n## Goal\nText.",
    );
    const matches = (text: string): boolean => filterEntry(entry, { command: "find", text });
    // Reversed words, words spread over the ID, title, and summary, and words inside longer words.
    for (const text of [
      "delegate bridge",
      "Bridge delegate",
      "worktree task uses",
      "herd deleg",
      " delegate \t\n bridge ",
    ])
      assert.equal(matches(text), true, text);
    for (const text of ["delegate lookout", "lookout bridge"]) assert.equal(matches(text), false, text);
    for (const text of ["", "   "]) assert.equal(matches(text), true, JSON.stringify(text));
  });

  test("returns archived entries only with --all or --status archived", () => {
    const fields = { type: "reference", summary: "Delegate with the Bridge" };
    const draft = makeEntry("draft", { ...fields, status: "draft" });
    const approved = makeEntry("approved", { ...fields, status: "approved" });
    const archived = makeEntry("archived", { ...fields, status: "archived" });
    const found = (options: { status?: string; all?: boolean; text?: string }): string[] =>
      [draft, approved, archived]
        .filter((entry) => filterEntry(entry, { command: "find", ...options }))
        .map((entry) => entry.id);
    assert.deepEqual(found({}), ["draft", "approved"]);
    assert.deepEqual(found({ all: true }), ["draft", "approved", "archived"]);
    for (const all of [false, true]) {
      assert.deepEqual(found({ all, status: "archived" }), ["archived"]);
      assert.deepEqual(found({ all, status: "draft" }), ["draft"]);
      assert.deepEqual(found({ all, status: "approved" }), ["approved"]);
    }
    assert.deepEqual(found({ status: "archived", text: "bridge delegate" }), ["archived"]);
    assert.deepEqual(found({ status: "archived", text: "delegate lookout" }), []);
  });

  test("subtracts months across year and month ends", () => {
    assert.equal(subtractMonths(new Date("2026-03-31T12:00:00.000Z"), 1), "2026-02-28");
    assert.equal(subtractMonths(new Date("2024-03-31T12:00:00.000Z"), 1), "2024-02-29");
    assert.equal(subtractMonths(new Date("2026-01-31T12:00:00.000Z"), 1), "2025-12-31");
    assert.equal(subtractMonths(new Date("2026-01-31T12:00:00.000Z"), 2), "2025-11-30");
  });

  test("returns only approved entries older than the cutoff", () => {
    const old = makeEntry("old", { type: "reference", summary: "Old", status: "approved", reviewed: "2025-12-30" });
    const boundary = makeEntry("boundary", {
      type: "reference",
      summary: "Boundary",
      status: "approved",
      reviewed: "2025-12-31",
    });
    const draft = makeEntry("draft", { type: "reference", summary: "Draft", status: "draft", reviewed: "2025-01-01" });
    assert.deepEqual(staleEntries([old, boundary, draft], 3, new Date("2026-03-31T12:00:00.000Z")), [old]);
  });

  test("never lists meetings as stale", () => {
    const meeting = meetingEntry("old-sync", { status: "approved", reviewed: "2025-03-31" });
    const contact = contactEntry("jane-doe", { status: "approved", reviewed: "2025-03-31" });
    assert.deepEqual(staleEntries([meeting, contact], 6, new Date("2026-03-31T12:00:00.000Z")), [contact]);
  });

  test("filters by contact", () => {
    const meeting = meetingEntry("sync", { contacts: ["jane-doe", "max-muster"] });
    assert.equal(filterEntry(meeting, { command: "find", contact: "jane-doe" }), true);
    assert.equal(filterEntry(meeting, { command: "find", contact: "erika-muster" }), false);
    assert.equal(filterEntry(contactEntry(), { command: "find", contact: "jane-doe" }), false);
  });
});
