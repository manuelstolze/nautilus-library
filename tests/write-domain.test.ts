import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { parse as parseToml } from "smol-toml";
import { scalar, type Entry } from "../src/domain/entry.ts";
import { commitMessage } from "../src/domain/commits.ts";
import { parseEntry, serializeEntry } from "../src/domain/markdown.ts";
import { appendTag } from "../src/domain/tags.ts";
import {
  applyEdit,
  approve,
  archive,
  draftNew,
  newIdRefusal,
  replaceSection,
  retype,
  type Transition,
} from "../src/domain/transitions.ts";
import { validateEntry, type ShelfContext } from "../src/domain/validation.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function parse(raw: string, id = "node-setup", shelf = "work"): Entry {
  const errors: string[] = [];
  const entry = parseEntry(shelf, id, raw, errors);
  assert.deepEqual(errors, []);
  return entry;
}

function ok(transition: Transition): Entry {
  assert.ok(transition.ok, transition.ok ? "" : transition.refusal);
  return transition.entry;
}

function refusal(transition: Transition): string {
  assert.equal(transition.ok, false);
  return transition.ok ? "" : transition.refusal;
}

function howTo(status = "draft", reviewed?: string): string {
  return [
    "---",
    "type: how-to",
    "summary: Install Node.",
    `status: ${status}`,
    ...(reviewed ? [`reviewed: ${reviewed}`] : []),
    "tags: setup",
    "---",
    "",
    "# Set up Node",
    "",
    "## Goal",
    "Node runs.",
    "",
    "## Prerequisites",
    "None.",
    "",
    "## Steps",
    "1. Install it.",
    "",
    "## Check",
    "Run node --version.",
    "",
  ].join("\n");
}

const HAND_WRITTEN = [
  "---",
  "type: reference",
  "",
  "summary:   Facts with   odd spacing.  ",
  "status: draft",
  "unknown-field: kept as is",
  "tags: setup,testing",
  "---",
  "",
  "",
  "# Hand written",
  "",
  "",
  "## Facts",
  "",
  "Some facts.   ",
  "",
  "",
  "## Source",
  "Somewhere.",
  "",
  "",
].join("\n");

describe("serializeEntry", () => {
  test("gives back every entry template and a hand-written entry byte for byte", () => {
    const templates = readdirSync(join(REPO_ROOT, "templates")).filter(
      (file) => file.endsWith(".md") && !file.endsWith(".template.md"),
    );
    assert.ok(templates.length >= 5);
    for (const file of templates) {
      const raw = readFileSync(join(REPO_ROOT, "templates", file), "utf8");
      assert.equal(serializeEntry(parse(raw)), raw, file);
    }
    assert.equal(serializeEntry(parse(HAND_WRITTEN)), HAND_WRITTEN);
  });

  test("changes only the line of a changed field and adds new fields last", () => {
    const entry = parse(HAND_WRITTEN);
    const changed = serializeEntry({ ...entry, frontmatter: { ...entry.frontmatter, status: "approved" } });
    assert.equal(changed, HAND_WRITTEN.replace("status: draft", "status: approved"));

    const added = serializeEntry({ ...entry, frontmatter: { ...entry.frontmatter, reviewed: "2026-11-17" } });
    assert.equal(
      added,
      HAND_WRITTEN.replace("tags: setup,testing\n---", "tags: setup,testing\nreviewed: 2026-11-17\n---"),
    );

    const { tags: _tags, ...withoutTags } = entry.frontmatter;
    assert.equal(
      serializeEntry({ ...entry, frontmatter: withoutTags }),
      HAND_WRITTEN.replace("tags: setup,testing\n", ""),
    );
  });
});

describe("transitions", () => {
  test("draftNew sets the type, draft status, creation date, and optional origin", () => {
    const entry = ok(
      draftNew(parse(howTo("approved", "2026-01-01").replace("type: how-to", "type: concept")), "how-to", {
        created: "2026-11-17",
        origin: "agent",
      }),
    );
    assert.equal(scalar(entry.frontmatter, "type"), "how-to");
    assert.equal(scalar(entry.frontmatter, "status"), "draft");
    assert.equal(scalar(entry.frontmatter, "created"), "2026-11-17");
    assert.equal(scalar(entry.frontmatter, "origin"), "agent");
    assert.equal("reviewed" in entry.frontmatter, false);
    assert.equal(entry.raw, howTo().replace("tags: setup", "tags: setup\ncreated: 2026-11-17\norigin: agent"));
  });

  test("edit, retype, approve, and archive keep created and origin", () => {
    const current = parse(howTo().replace("tags: setup", "tags: setup\ncreated: 2026-11-01\norigin: agent"));
    const edited = ok(applyEdit(current, parse(howTo().replace("Node runs.", "Node 26 runs.")), { smallFix: false }));
    const retyped = ok(
      retype(current, "troubleshooting", "# Node fails\n\n## Symptom\nA.\n\n## Cause\nB.\n\n## Fix\nC."),
    );
    const approved = ok(approve(current, "2026-11-17"));
    const archived = ok(archive(current));
    for (const entry of [edited, retyped, approved, archived]) {
      assert.equal(scalar(entry.frontmatter, "created"), "2026-11-01");
      assert.equal(scalar(entry.frontmatter, "origin"), "agent");
    }
  });

  test("newIdRefusal refuses an invalid or existing ID", () => {
    assert.equal(newIdRefusal("work", "Bad_ID", new Set()), "invalid entry ID: use lowercase kebab-case");
    assert.equal(newIdRefusal("work", "node-setup", new Set(["node-setup"])), "entry work/node-setup already exists");
    assert.equal(newIdRefusal("work", "node-setup", new Set()), undefined);
  });

  test("replaceSection sets an approved entry to draft and keeps reviewed", () => {
    const entry = ok(
      replaceSection(parse(howTo("approved", "2026-01-01")), "Steps", "1. Download it.\n2. Install it.\n", {
        smallFix: false,
      }),
    );
    assert.equal(scalar(entry.frontmatter, "status"), "draft");
    assert.equal(scalar(entry.frontmatter, "reviewed"), "2026-01-01");
    assert.equal(
      entry.raw,
      howTo("draft", "2026-01-01").replace("## Steps\n1. Install it.\n", "## Steps\n1. Download it.\n2. Install it.\n"),
    );
    assert.equal(
      entry.sections.find((section) => section.name === "Steps")?.content,
      "## Steps\n1. Download it.\n2. Install it.",
    );
  });

  test("replaceSection with smallFix keeps the status, and accepts a leading heading", () => {
    const approved = ok(
      replaceSection(parse(howTo("approved", "2026-01-01")), "Check", "## Check\nRun `node -v`.", { smallFix: true }),
    );
    assert.equal(scalar(approved.frontmatter, "status"), "approved");
    assert.equal(approved.raw, howTo("approved", "2026-01-01").replace("Run node --version.", "Run `node -v`."));
    const draft = ok(replaceSection(parse(howTo()), "Goal", "Node works.", { smallFix: true }));
    assert.equal(scalar(draft.frontmatter, "status"), "draft");
  });

  test("applyEdit keeps the status rules and refuses a type change", () => {
    const current = parse(howTo("approved", "2026-01-01"));
    const replacement = parse(howTo("approved", "2099-01-01").replace("Node runs.", "Node 26 runs."));
    const changed = ok(applyEdit(current, replacement, { smallFix: false }));
    assert.equal(scalar(changed.frontmatter, "status"), "draft");
    assert.equal(scalar(changed.frontmatter, "reviewed"), "2026-01-01");
    const fixed = ok(applyEdit(current, replacement, { smallFix: true }));
    assert.equal(scalar(fixed.frontmatter, "status"), "approved");
    assert.equal(fixed.raw, howTo("approved", "2026-01-01").replace("Node runs.", "Node 26 runs."));

    const draft = parse(howTo());
    const sneaky = ok(applyEdit(draft, parse(howTo("approved", "2026-11-17")), { smallFix: true }));
    assert.equal(scalar(sneaky.frontmatter, "status"), "draft");
    assert.equal("reviewed" in sneaky.frontmatter, false);

    assert.equal(
      refusal(applyEdit(current, parse(howTo().replace("type: how-to", "type: concept")), { smallFix: false })),
      "edit cannot change the type of work/node-setup; use retype",
    );
  });

  test("retype sets the new type and body as a draft and keeps the other fields", () => {
    const entry = ok(
      retype(
        parse(howTo("approved", "2026-01-01")),
        "troubleshooting",
        "# Node fails\n\n## Symptom\nA.\n\n## Cause\nB.\n\n## Fix\nC.",
      ),
    );
    assert.equal(scalar(entry.frontmatter, "type"), "troubleshooting");
    assert.equal(scalar(entry.frontmatter, "status"), "draft");
    assert.equal(scalar(entry.frontmatter, "reviewed"), "2026-01-01");
    assert.deepEqual(
      entry.sections.map((section) => section.name),
      ["Symptom", "Cause", "Fix"],
    );
    assert.ok(entry.raw.endsWith("---\n\n# Node fails\n\n## Symptom\nA.\n\n## Cause\nB.\n\n## Fix\nC.\n"));
    assert.equal(refusal(retype(parse(howTo()), "how-to", "# X\n")), "work/node-setup already has type how-to");
    assert.equal(
      refusal(retype(parse(howTo()), "concept", "---\ntype: concept\n---\n# X\n")),
      "retype reads only the title and sections; leave out the frontmatter",
    );
  });

  test("retype to a meeting needs a date, and --date fits only a meeting", () => {
    const meetingBody = "# Node sync\n\n## Topics\nA.\n\n## Decisions\nB.\n\n## Actions\nC.";
    const entry = ok(retype(parse(howTo()), "meeting", meetingBody, { date: "2026-11-16" }));
    assert.equal(scalar(entry.frontmatter, "type"), "meeting");
    assert.equal(scalar(entry.frontmatter, "date"), "2026-11-16");
    assert.ok(
      entry.raw.startsWith(
        "---\ntype: meeting\nsummary: Install Node.\nstatus: draft\ntags: setup\ndate: 2026-11-16\n---\n",
      ),
    );
    assert.equal(
      refusal(retype(parse(howTo()), "meeting", meetingBody)),
      "retype to meeting needs --date <YYYY-MM-DD>",
    );
    assert.equal(
      refusal(retype(parse(howTo()), "concept", "# X\n", { date: "2026-11-16" })),
      "--date is only allowed when retyping to meeting",
    );
  });

  test("retype from a meeting drops the fields only a meeting may have", () => {
    const meeting = parse(
      [
        "---",
        "type: meeting",
        "summary: Sync.",
        "status: draft",
        "date: 2026-11-16",
        "contacts: jane-doe",
        "attendees: Erika Muster",
        "---",
        "",
        "# Sync",
        "",
        "## Topics",
        "A.",
        "",
        "## Decisions",
        "B.",
        "",
        "## Actions",
        "C.",
        "",
      ].join("\n"),
      "sync",
    );
    const entry = ok(retype(meeting, "reference", "# Sync facts\n\n## Facts\nA.\n\n## Source\nB.\n"));
    assert.deepEqual(entry.frontmatter, {
      type: "reference",
      summary: "Sync.",
      status: "draft",
      contacts: ["jane-doe"],
    });
  });

  test("retype refuses to move a contact that other entries name", () => {
    const contact = parse(
      "---\ntype: contact\nsummary: Lead.\nstatus: draft\n---\n\n# Jane Doe\n\n## Role\nA.\n\n## Reach\nB.\n\n## Ask about\nC.\n",
      "jane-doe",
    );
    const body = "# Jane facts\n\n## Facts\nA.\n\n## Source\nB.\n";
    assert.equal(
      refusal(retype(contact, "reference", body, { namedBy: ["platform-sync", "login-fails"] })),
      "cannot retype work/jane-doe: work/platform-sync and work/login-fails name it in contacts",
    );
    assert.equal(scalar(ok(retype(contact, "reference", body, { namedBy: [] })).frontmatter, "type"), "reference");
  });

  test("approve sets approved and the date, also again on an approved entry", () => {
    const entry = ok(approve(parse(howTo()), "2026-11-17"));
    assert.equal(scalar(entry.frontmatter, "status"), "approved");
    assert.equal(
      entry.raw,
      howTo().replace("status: draft\ntags: setup", "status: approved\ntags: setup\nreviewed: 2026-11-17"),
    );
    const again = ok(approve(parse(howTo("approved", "2026-01-01")), "2026-11-17"));
    assert.equal(again.raw, howTo("approved", "2026-11-17"));
  });

  test("archive sets archived and replaced-by and checks the replacement", () => {
    const current = parse(howTo("approved", "2026-01-01"));
    const replacement = parse(howTo(), "node-install");
    const entry = ok(archive(current, replacement));
    assert.equal(scalar(entry.frontmatter, "status"), "archived");
    assert.equal(scalar(entry.frontmatter, "replaced-by"), "node-install");
    assert.equal(scalar(ok(archive(current)).frontmatter, "status"), "archived");

    assert.equal(
      refusal(archive(current, parse(howTo("archived"), "node-install"))),
      "the replacement work/node-install is archived",
    );
    assert.equal(
      refusal(archive(current, parse(howTo(), "node-install", "private"))),
      'the replacement must be on shelf "work"',
    );
    assert.equal(refusal(archive(current, current)), "an entry cannot replace itself");
  });

  test("refuses to change an archived entry", () => {
    const archived = parse(howTo("archived"));
    assert.equal(
      refusal(applyEdit(archived, parse(howTo()), { smallFix: false })),
      "cannot edit work/node-setup: the entry is archived",
    );
    assert.equal(
      refusal(replaceSection(archived, "Steps", "x", { smallFix: true })),
      "cannot edit work/node-setup: the entry is archived",
    );
    assert.equal(refusal(retype(archived, "concept", "# X\n")), "cannot retype work/node-setup: the entry is archived");
    assert.equal(refusal(approve(archived, "2026-11-17")), "cannot approve work/node-setup: the entry is archived");
    assert.equal(refusal(archive(archived)), "work/node-setup is already archived");
  });

  test("refuses an unknown section", () => {
    assert.equal(
      refusal(replaceSection(parse(howTo()), "Unknown", "x", { smallFix: false })),
      "unknown section for work/node-setup",
    );
  });
});

describe("validateEntry", () => {
  const context = (overrides: Partial<ShelfContext> = {}): ShelfContext => ({
    shelf: "work",
    tags: new Set(["setup"]),
    entryTypes: new Map([["node-setup", "how-to"]]),
    linkFacts: (_entry, target) => ({ insideEntries: true, exists: target === "node-setup.md" }),
    ...overrides,
  });

  test("accepts a valid entry", () => {
    assert.deepEqual(validateEntry(parse(howTo()), context()), { errors: [], warnings: [] });
  });

  test("reports a missing section, an unknown tag, and a link to an entry not on the shelf", () => {
    const raw = howTo()
      .replace("tags: setup", "tags: setup, billing")
      .replace("## Check\nRun node --version.", "See [other](other-entry.md).");
    const result = validateEntry(parse(raw), context());
    assert.deepEqual(result.errors, [
      'work/node-setup: missing section "Check"',
      'work/node-setup: tag "billing" is not defined on shelf work',
      "work/node-setup: relative entry link does not exist",
    ]);
  });
});

describe("commit messages and tags", () => {
  test("builds the seven commit messages", () => {
    assert.equal(commitMessage("add", "node-setup"), "📝 docs(library): draft node-setup");
    assert.equal(commitMessage("edit", "node-setup"), "📝 docs(library): change node-setup");
    assert.equal(commitMessage("small-fix", "node-setup"), "✏️ fix(library): small fix in node-setup");
    assert.equal(
      commitMessage("retype", "node-setup", "troubleshooting"),
      "📝 docs(library): retype node-setup as troubleshooting",
    );
    assert.equal(commitMessage("approve", "node-setup"), "📝 docs(library): approve node-setup");
    assert.equal(commitMessage("archive", "node-setup"), "📝 docs(library): archive node-setup");
    assert.equal(commitMessage("tag-add", "billing"), "📝 docs(library): add tag billing");
  });

  test("appendTag keeps the original text as a prefix", () => {
    const original = '# Topics\nsetup = "Installing tools."   # trailing comment\n\n';
    const appended = appendTag(original, "billing", "Billing and invoices.", new Set(["setup"]));
    assert.deepEqual(appended, { ok: true, text: `${original}billing = "Billing and invoices."\n` });

    const noNewline = appendTag('setup = "Installing tools."', "billing", "Billing.", new Set(["setup"]));
    assert.deepEqual(noNewline, { ok: true, text: 'setup = "Installing tools."\nbilling = "Billing."\n' });
    assert.deepEqual(appendTag("", "billing", "Billing.", new Set()), { ok: true, text: 'billing = "Billing."\n' });
  });

  test("appendTag escapes the meaning so that TOML reads it back", () => {
    const meaning = 'Say "hi" \\ then\ttab';
    const appended = appendTag('setup = "x"\n', "quotes", meaning, new Set(["setup"]));
    assert.ok(appended.ok);
    assert.deepEqual({ ...parseToml(appended.ok ? appended.text : "") }, { setup: "x", quotes: meaning });
  });

  test("appendTag refuses an invalid name, an existing name, and an empty meaning", () => {
    assert.deepEqual(appendTag("", "Bad Name", "x", new Set()), {
      ok: false,
      refusal: "invalid tag name: use lowercase kebab-case",
    });
    assert.deepEqual(appendTag("", "setup", "x", new Set(["setup"])), {
      ok: false,
      refusal: 'tag "setup" already exists',
    });
    assert.deepEqual(appendTag("", "billing", "  ", new Set()), {
      ok: false,
      refusal: "the tag meaning must not be empty",
    });
  });
});
