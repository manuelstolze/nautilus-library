import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { addEntry as addEntryCommand } from "../src/commands/add.ts";
import { approveEntry } from "../src/commands/approve.ts";
import { archiveEntry } from "../src/commands/archive.ts";
import { editEntry } from "../src/commands/edit.ts";
import { findEntries } from "../src/commands/find.ts";
import { listEntries } from "../src/commands/list.ts";
import type { Input } from "../src/commands/ports.ts";
import { retypeEntry } from "../src/commands/retype.ts";
import { showEntry } from "../src/commands/show.ts";
import { addTag } from "../src/commands/tag-add.ts";
import type { WriteResult } from "../src/commands/write.ts";
import { LibraryError, exitCodeOf, type ErrorCode, type ErrorDetails } from "../src/domain/errors.ts";
import { FakeEnvironment } from "./fakes/fake-environment.ts";
import { FakeGit } from "./fakes/fake-git.ts";
import { MemoryStore } from "./fakes/memory-store.ts";

const SECTIONS: Record<string, string[]> = {
  concept: ["What it is", "How it works", "Related"],
  "how-to": ["Goal", "Prerequisites", "Steps", "Check"],
  reference: ["Facts", "Source"],
  troubleshooting: ["Symptom", "Cause", "Fix"],
};
const WORK_PATH = "/shelves/work";
const PRIVATE_PATH = "/shelves/private";
const TODAY = new Date("2026-11-17T09:00:00.000Z");

function entry(type: string, status = "draft", reviewed?: string, sections = SECTIONS[type]): string {
  const fields = [
    `type: ${type}`,
    "summary: A summary.",
    `status: ${status}`,
    ...(reviewed ? [`reviewed: ${reviewed}`] : []),
    "tags: setup",
  ];
  return `---\n${fields.join("\n")}\n---\n\n# Title\n\n${sections.map((name) => `## ${name}\nContent for ${name}.`).join("\n\n")}\n`;
}

function stdin(text: string): Input {
  return { readStdin: () => text };
}

const NO_STDIN: Input = { readStdin: () => assert.fail("this command must not read stdin") };

function addEntry(
  environment: FakeEnvironment,
  input: Input,
  options: Omit<Parameters<typeof addEntryCommand>[2], "created">,
): WriteResult {
  return addEntryCommand(environment, input, { ...options, created: "2026-11-17" });
}

function setup() {
  const environment = new FakeEnvironment();
  const work = new MemoryStore("work");
  const workGit = new FakeGit(true);
  const privateStore = new MemoryStore("private");
  const privateGit = new FakeGit(true);
  environment.addShelf("work", WORK_PATH, work, workGit);
  environment.addShelf("private", PRIVATE_PATH, privateStore, privateGit);
  return { environment, work, workGit, privateStore, privateGit };
}

/** The errors that a refused write names in its error's details. */
function errorsOf(result: WriteResult): string[] {
  return (result.error?.details.errors ?? []) as string[];
}

function put(store: MemoryStore, id: string, markdown: string): void {
  store.entryFiles.set(`entries/${id}.md`, markdown);
}

function assertNothingWritten(...shelves: Array<{ store: MemoryStore; git: FakeGit }>): void {
  for (const { store, git } of shelves) {
    assert.deepEqual(store.writes, []);
    assert.deepEqual(git.commits, []);
  }
}

function assertNoPaths(result: WriteResult): void {
  const text = JSON.stringify(result);
  assert.equal(text.includes(WORK_PATH), false, text);
  assert.equal(text.includes(PRIVATE_PATH), false, text);
}

describe("add", () => {
  test("drafts an entry on the named shelf with one commit, and pushes only that shelf", () => {
    const { environment, work, workGit, privateStore, privateGit } = setup();
    const result = addEntry(environment, stdin(entry("how-to", "approved", "2026-01-01")), {
      type: "how-to",
      id: "node-setup",
      shelf: "work",
    });
    assert.deepEqual(result, {
      shelf: "work",
      id: "node-setup",
      status: "draft",
      written: true,
      warnings: [],
      exitCode: 0,
    });
    assert.equal(
      work.entryFiles.get("entries/node-setup.md"),
      entry("how-to").replace("tags: setup\n---", "tags: setup\ncreated: 2026-11-17\n---"),
    );
    assert.deepEqual(workGit.commits, [
      { file: "entries/node-setup.md", message: "📝 docs(library): draft node-setup" },
    ]);
    assertNothingWritten({ store: privateStore, git: privateGit });
    assert.deepEqual([workGit.pushCalls, privateGit.pushCalls, privateGit.fetchCalls], [1, 0, 0]);
  });

  test("marks an unrequested draft with its origin", () => {
    const { environment, work } = setup();
    const result = addEntry(environment, stdin(entry("reference")), {
      type: "reference",
      id: "agent-draft",
      origin: "agent",
      shelf: "work",
    });
    assert.equal(result.exitCode, 0);
    assert.match(work.entryFiles.get("entries/agent-draft.md")!, /^created: 2026-11-17\norigin: agent$/m);
  });

  test("drafts a valid meeting that names a contact on its shelf", () => {
    const { environment, work, workGit, privateStore } = setup();
    put(
      work,
      "jane-doe",
      "---\ntype: contact\nsummary: Platform lead.\nstatus: draft\n---\n\n# Jane Doe\n\n## Role\nLead.\n\n## Reach\nChat.\n\n## Ask about\nDeploys.\n",
    );
    put(
      privateStore,
      "max-muster",
      "---\ntype: contact\nsummary: Private contact.\nstatus: draft\n---\n\n# Max Muster\n\n## Role\nx\n\n## Reach\nx\n\n## Ask about\nx\n",
    );
    const meeting = [
      "---",
      "type: meeting",
      "summary: Weekly platform sync.",
      "status: draft",
      "date: 2026-11-16",
      "contacts: jane-doe",
      "attendees: Erika Muster",
      "---",
      "",
      "# Platform sync",
      "",
      "## Topics",
      "Deploys.",
      "",
      "## Decisions",
      "Ship weekly.",
      "",
      "## Actions",
      "Jane writes the runbook.",
      "",
    ].join("\n");
    const result = addEntry(environment, stdin(meeting), { type: "meeting", id: "platform-sync", shelf: "work" });
    assert.deepEqual(result, {
      shelf: "work",
      id: "platform-sync",
      status: "draft",
      written: true,
      warnings: [],
      exitCode: 0,
    });
    assert.equal(
      work.entryFiles.get("entries/platform-sync.md"),
      meeting.replace("---\n\n# Platform sync", "created: 2026-11-17\n---\n\n# Platform sync"),
    );
    assert.deepEqual(workGit.commits, [
      { file: "entries/platform-sync.md", message: "📝 docs(library): draft platform-sync" },
    ]);

    const foreign = addEntry(environment, stdin(meeting.replace("contacts: jane-doe", "contacts: max-muster")), {
      type: "meeting",
      id: "other-sync",
      shelf: "work",
    });
    assert.equal(foreign.exitCode, 3);
    assert.deepEqual(errorsOf(foreign), [
      'work/other-sync: contact "max-muster" does not name an entry on shelf "work"',
    ]);
    assert.equal(work.entryFiles.has("entries/other-sync.md"), false);
  });

  test("uses the shelf named by --shelf", () => {
    const { environment, privateStore, privateGit, work, workGit } = setup();
    privateStore.tags.add("setup");
    const result = addEntry(environment, stdin(entry("reference")), {
      type: "reference",
      id: "facts",
      shelf: "private",
    });
    assert.equal(result.exitCode, 0);
    assert.deepEqual(
      privateGit.commits.map((commit) => commit.file),
      ["entries/facts.md"],
    );
    assertNothingWritten({ store: work, git: workGit });
  });

  test("refuses an existing or invalid ID and changes nothing", () => {
    const { environment, work, workGit } = setup();
    put(work, "node-setup", entry("how-to"));
    const duplicate = addEntry(environment, stdin(entry("how-to")), {
      type: "how-to",
      id: "node-setup",
      shelf: "work",
    });
    assert.equal(duplicate.exitCode, 3);
    assert.deepEqual(errorsOf(duplicate), ["entry work/node-setup already exists"]);
    const invalid = addEntry(environment, stdin(entry("how-to")), { type: "how-to", id: "Node_Setup", shelf: "work" });
    assert.equal(invalid.exitCode, 3);
    assert.deepEqual(errorsOf(invalid), ["invalid entry ID: use lowercase kebab-case"]);
    assert.equal(invalid.id, undefined);
    assertNothingWritten({ store: work, git: workGit });
  });

  test("refuses an entry with a missing section or an unknown tag and writes nothing", () => {
    const { environment, work, workGit } = setup();
    const missing = addEntry(
      environment,
      stdin(entry("how-to", "draft", undefined, ["Goal", "Prerequisites", "Steps"])),
      { type: "how-to", id: "node-setup", shelf: "work" },
    );
    assert.equal(missing.exitCode, 3);
    assert.deepEqual(errorsOf(missing), ['work/node-setup: missing section "Check"']);
    const unknownTag = addEntry(environment, stdin(entry("how-to").replace("tags: setup", "tags: billing")), {
      type: "how-to",
      id: "node-setup",
      shelf: "work",
    });
    assert.equal(unknownTag.exitCode, 3);
    assert.deepEqual(errorsOf(unknownTag), ['work/node-setup: tag "billing" is not defined on shelf work']);
    assertNothingWritten({ store: work, git: workGit });
  });

  test("exits 1 for empty stdin and 2 for an unknown shelf, also without shelves", () => {
    const { environment, work, workGit } = setup();
    assert.deepEqual(
      addEntry(environment, stdin("  \n"), { type: "how-to", id: "node-setup", shelf: "work" }),
      stopped("usage", "add reads its content from stdin, but stdin is empty"),
    );
    const unknown = addEntry(environment, NO_STDIN, { type: "how-to", id: "node-setup", shelf: "other" });
    assert.deepEqual(
      unknown,
      stopped("shelf-not-found", 'unknown shelf "other"; registered shelves: work, private', {
        shelf: "other",
        registered: ["work", "private"],
      }),
    );
    assertNothingWritten({ store: work, git: workGit });

    const empty = addEntry(new FakeEnvironment(), NO_STDIN, { type: "how-to", id: "node-setup", shelf: "work" });
    assert.deepEqual(
      empty,
      stopped("shelf-not-found", 'unknown shelf "work"; registered shelves: (none)', { shelf: "work", registered: [] }),
    );
  });

  test("exits 4 for a shelf that is not a Git repository and 2 for a missing shelf", () => {
    const { environment, work } = setup();
    work.status = "not-git";
    assert.deepEqual(
      addEntry(environment, NO_STDIN, { type: "how-to", id: "x", shelf: "work" }),
      stopped("external", "work: shelf is not a Git repository", { shelf: "work" }),
    );
    work.status = "missing";
    assert.deepEqual(
      addEntry(environment, NO_STDIN, { type: "how-to", id: "x", shelf: "work" }),
      stopped("shelf-not-found", "work: shelf is missing", { shelf: "work" }),
    );
  });
});

describe("writes name their shelf", () => {
  const usage = stopped("usage", "name the shelf to write to with --shelf <name>; there is no default shelf");

  test("add and tag add without a shelf fail with usage and write nothing", () => {
    const { environment, work, workGit, privateStore, privateGit } = setup();
    assert.deepEqual(addEntry(environment, stdin(entry("how-to")), { type: "how-to", id: "node-setup" }), usage);
    assert.deepEqual(addTag(environment, { name: "billing", meaning: "Billing." }), usage);
    assertNothingWritten({ store: work, git: workGit }, { store: privateStore, git: privateGit });
  });

  test("edit with an ID on two shelves fails with usage unless the shelf is named", () => {
    const { environment, work, workGit, privateStore } = setup();
    put(work, "node-setup", entry("how-to"));
    put(privateStore, "node-setup", entry("how-to"));
    const ambiguous = editEntry(environment, stdin("New."), { id: "node-setup", section: "Goal", smallFix: false });
    assert.equal(ambiguous.error?.code, "ambiguous-entry");
    assert.equal(ambiguous.error?.category, "usage");
    assert.equal(ambiguous.exitCode, 1);
    assertNothingWritten({ store: work, git: workGit });

    for (const options of [{ id: "work/node-setup" }, { id: "node-setup", shelf: "work" }]) {
      const named = editEntry(environment, stdin("Newer " + options.id + "."), {
        ...options,
        section: "Goal",
        smallFix: false,
      });
      assert.equal(named.exitCode, 0, JSON.stringify(named));
      assert.equal(named.shelf, "work");
    }
  });

  test("edit with a unique bare ID succeeds, and reads without --shelf cover every shelf", () => {
    const { environment, work, privateStore } = setup();
    put(work, "node-setup", entry("how-to"));
    put(privateStore, "facts", entry("reference"));
    const edited = editEntry(environment, stdin("New."), { id: "facts", section: "Facts", smallFix: false });
    assert.equal(edited.exitCode, 0, JSON.stringify(edited));
    assert.equal(edited.shelf, "private");

    const shelves = (entries: Array<{ shelf: string }>) => [...new Set(entries.map((item) => item.shelf))].sort();
    assert.deepEqual(shelves(findEntries(environment, { all: false }).entries), ["private", "work"]);
    assert.deepEqual(shelves(listEntries(environment, { stale: false, months: 6 }, TODAY).entries), [
      "private",
      "work",
    ]);
    assert.equal(showEntry(environment, { id: "facts" }).entry?.shelf, "private");
    assert.equal(showEntry(environment, { id: "node-setup" }).entry?.shelf, "work");
  });
});

function stopped(code: ErrorCode, message: string, details: ErrorDetails = {}): WriteResult {
  return { written: false, warnings: [], error: new LibraryError(code, message, details), exitCode: exitCodeOf(code) };
}

describe("tag add", () => {
  test("appends one line, keeps the rest of tags.toml, and commits it", () => {
    const { environment, work, workGit } = setup();
    work.tagsText = '# Topics\nsetup = "Installing tools."';
    const result = addTag(environment, { name: "billing", meaning: "Billing and invoices.", shelf: "work" });
    assert.deepEqual(result, {
      shelf: "work",
      id: "billing",
      status: "added",
      written: true,
      warnings: [],
      exitCode: 0,
    });
    assert.equal(work.tagsText, '# Topics\nsetup = "Installing tools."\nbilling = "Billing and invoices."\n');
    assert.deepEqual(workGit.commits, [{ file: "tags.toml", message: "📝 docs(library): add tag billing" }]);
  });

  test("refuses a duplicate or invalid name and an empty meaning", () => {
    const { environment, work, workGit } = setup();
    assert.deepEqual(errorsOf(addTag(environment, { name: "setup", meaning: "Again.", shelf: "work" })), [
      'tag "setup" already exists',
    ]);
    assert.equal(addTag(environment, { name: "Bad Name", meaning: "x", shelf: "work" }).exitCode, 3);
    assert.equal(addTag(environment, { name: "billing", meaning: " ", shelf: "work" }).exitCode, 3);
    assertNothingWritten({ store: work, git: workGit });
  });

  test("refuses to append to tags.toml that does not parse, and so do entry writes", () => {
    const { environment, work, workGit } = setup();
    work.tagsText = "not valid = [\n";
    assert.deepEqual(errorsOf(addTag(environment, { name: "billing", meaning: "Billing.", shelf: "work" })), [
      "work/tags.toml: invalid TOML",
    ]);
    const added = addEntry(environment, stdin(entry("how-to").replace("tags: setup\n", "")), {
      type: "how-to",
      id: "node-setup",
      shelf: "work",
    });
    assert.deepEqual(errorsOf(added), ["work/tags.toml: invalid TOML"]);
    assertNothingWritten({ store: work, git: workGit });
  });
});

describe("edit", () => {
  test("a section edit sets an approved entry to draft, keeps reviewed, and commits a change", () => {
    const { environment, work, workGit } = setup();
    put(work, "node-setup", entry("how-to", "approved", "2026-01-01"));
    const result = editEntry(environment, stdin("New steps.\n"), {
      id: "node-setup",
      section: "Steps",
      smallFix: false,
    });
    assert.equal(result.exitCode, 0);
    assert.equal(result.status, "draft");
    assert.equal(
      work.entryFiles.get("entries/node-setup.md"),
      entry("how-to", "draft", "2026-01-01").replace("Content for Steps.", "New steps."),
    );
    assert.deepEqual(workGit.commits, [
      { file: "entries/node-setup.md", message: "📝 docs(library): change node-setup" },
    ]);
  });

  test("a small fix keeps the entry approved and commits a small fix", () => {
    const { environment, work, workGit } = setup();
    put(work, "node-setup", entry("how-to", "approved", "2026-01-01"));
    const result = editEntry(environment, stdin("Fixed typo."), {
      id: "work/node-setup",
      section: "Steps",
      smallFix: true,
    });
    assert.equal(result.status, "approved");
    assert.deepEqual(workGit.commits, [
      { file: "entries/node-setup.md", message: "✏️ fix(library): small fix in node-setup" },
    ]);
  });

  test("a whole-entry edit replaces the entry and keeps the status rules", () => {
    const { environment, work } = setup();
    const original = entry("how-to").replace("tags: setup", "tags: setup\ncreated: 2026-11-01\norigin: agent");
    put(work, "node-setup", original);
    const replacement = entry("how-to", "approved", "2026-11-17").replace("A summary.", "A better summary.");
    const result = editEntry(environment, stdin(replacement), { id: "node-setup", smallFix: false });
    assert.equal(result.exitCode, 0);
    assert.equal(
      work.entryFiles.get("entries/node-setup.md"),
      entry("how-to")
        .replace("A summary.", "A better summary.")
        .replace("tags: setup", "tags: setup\ncreated: 2026-11-01\norigin: agent"),
    );
  });

  test("refuses an archived entry, an unknown section, and a type change", () => {
    const { environment, work, workGit } = setup();
    put(work, "old", entry("how-to", "archived"));
    put(work, "node-setup", entry("how-to"));
    assert.deepEqual(errorsOf(editEntry(environment, stdin("x"), { id: "old", section: "Steps", smallFix: false })), [
      "cannot edit work/old: the entry is archived",
    ]);
    assert.deepEqual(
      errorsOf(editEntry(environment, stdin("x"), { id: "node-setup", section: "Nope", smallFix: false })),
      ["unknown section for work/node-setup"],
    );
    const typeChange = editEntry(environment, stdin(entry("reference")), { id: "node-setup", smallFix: false });
    assert.equal(typeChange.exitCode, 3);
    assert.deepEqual(errorsOf(typeChange), ["edit cannot change the type of work/node-setup; use retype"]);
    assertNothingWritten({ store: work, git: workGit });
  });

  test("stops for an unknown or ambiguous ID and for empty stdin, before writing", () => {
    const { environment, work, workGit, privateStore, privateGit } = setup();
    put(work, "same", entry("how-to"));
    put(privateStore, "same", entry("how-to"));
    assert.deepEqual(
      editEntry(environment, stdin("x"), { id: "missing", smallFix: false }),
      stopped("entry-not-found", "unknown entry ID: missing", { id: "missing" }),
    );
    assert.deepEqual(
      editEntry(environment, stdin("x"), { id: "Bad/../x", smallFix: false }),
      stopped("entry-not-found", "unknown entry ID"),
    );
    assert.deepEqual(
      editEntry(environment, stdin("x"), { id: "same", smallFix: false }),
      stopped("ambiguous-entry", 'ambiguous entry ID "same"; use one of: work/same, private/same', {
        matches: ["work/same", "private/same"],
      }),
    );
    assert.equal(editEntry(environment, stdin(""), { id: "work/same", smallFix: false }).exitCode, 1);
    assertNothingWritten({ store: work, git: workGit }, { store: privateStore, git: privateGit });
  });

  test("an edit that changes nothing writes and commits nothing", () => {
    const { environment, work, workGit } = setup();
    put(work, "node-setup", entry("how-to"));
    const result = editEntry(environment, stdin("Content for Steps."), {
      id: "node-setup",
      section: "Steps",
      smallFix: true,
    });
    assert.equal(result.exitCode, 0);
    assert.equal(result.written, false);
    assert.deepEqual(result.warnings, ["work/node-setup is unchanged; nothing was written or committed"]);
    assertNothingWritten({ store: work, git: workGit });
  });
});

describe("retype", () => {
  const TROUBLESHOOTING = "# Node fails\n\n## Symptom\nIt fails.\n\n## Cause\nOld Node.\n\n## Fix\nUpgrade.\n";

  test("retypes an entry to a meeting with --date and back without its date", () => {
    const { environment, work, workGit } = setup();
    put(work, "node-setup", entry("how-to"));
    const meetingBody = "# Node sync\n\n## Topics\nA.\n\n## Decisions\nB.\n\n## Actions\nC.\n";
    const missing = retypeEntry(environment, stdin(meetingBody), { id: "node-setup", type: "meeting" });
    assert.deepEqual(errorsOf(missing), ["retype to meeting needs --date <YYYY-MM-DD>"]);
    const bad = retypeEntry(environment, stdin(meetingBody), { id: "node-setup", type: "meeting", date: "16.11.2026" });
    assert.deepEqual(errorsOf(bad), ['work/node-setup: date "16.11.2026" is not a YYYY-MM-DD date']);
    assert.deepEqual(workGit.commits, []);

    assert.equal(
      retypeEntry(environment, stdin(meetingBody), { id: "node-setup", type: "meeting", date: "2026-11-16" }).exitCode,
      0,
    );
    assert.match(work.entryFiles.get("entries/node-setup.md")!, /^date: 2026-11-16$/m);
    assert.equal(
      retypeEntry(environment, stdin(TROUBLESHOOTING), { id: "node-setup", type: "troubleshooting" }).exitCode,
      0,
    );
    assert.doesNotMatch(work.entryFiles.get("entries/node-setup.md")!, /^date:/m);
    assert.equal(workGit.commits.length, 2);
  });

  test("refuses to retype a contact that entries on its shelf name", () => {
    const { environment, work, workGit, privateStore } = setup();
    const contact =
      "---\ntype: contact\nsummary: Lead.\nstatus: draft\n---\n\n# Jane Doe\n\n## Role\nA.\n\n## Reach\nB.\n\n## Ask about\nC.\n";
    put(work, "jane-doe", contact);
    put(work, "login-fails", entry("troubleshooting").replace("tags: setup", "tags: setup\ncontacts: jane-doe"));
    put(privateStore, "jane-doe", contact);
    put(privateStore, "notes", entry("reference").replace("tags: setup", "contacts: jane-doe"));
    const body = "# Jane facts\n\n## Facts\nA.\n\n## Source\nB.\n";
    const refused = retypeEntry(environment, stdin(body), { id: "work/jane-doe", type: "reference" });
    assert.equal(refused.exitCode, 3);
    assert.deepEqual(errorsOf(refused), ["cannot retype work/jane-doe: work/login-fails names it in contacts"]);
    assertNothingWritten({ store: work, git: workGit });
  });

  test("produces a valid draft of the new type and commits it", () => {
    const { environment, work, workGit } = setup();
    put(work, "node-setup", entry("how-to", "approved", "2026-01-01"));
    const result = retypeEntry(environment, stdin(TROUBLESHOOTING), { id: "node-setup", type: "troubleshooting" });
    assert.equal(result.exitCode, 0);
    assert.equal(result.status, "draft");
    assert.equal(
      work.entryFiles.get("entries/node-setup.md"),
      "---\ntype: troubleshooting\nsummary: A summary.\nstatus: draft\nreviewed: 2026-01-01\ntags: setup\n---\n\n" +
        TROUBLESHOOTING,
    );
    assert.deepEqual(workGit.commits, [
      { file: "entries/node-setup.md", message: "📝 docs(library): retype node-setup as troubleshooting" },
    ]);
  });

  test("refuses an unchanged type and a body that does not fit, and exits 1 without stdin", () => {
    const { environment, work, workGit } = setup();
    put(work, "node-setup", entry("how-to"));
    assert.deepEqual(errorsOf(retypeEntry(environment, stdin(TROUBLESHOOTING), { id: "node-setup", type: "how-to" })), [
      "work/node-setup already has type how-to",
    ]);
    const misfit = retypeEntry(environment, stdin("# Node\n\n## Facts\nA.\n\n## Source\nB.\n"), {
      id: "node-setup",
      type: "troubleshooting",
    });
    assert.equal(misfit.exitCode, 3);
    assert.ok(errorsOf(misfit).includes('work/node-setup: missing section "Symptom"'));
    assert.equal(retypeEntry(environment, stdin(""), { id: "node-setup", type: "troubleshooting" }).exitCode, 1);
    assertNothingWritten({ store: work, git: workGit });
  });
});

describe("existing entries that fail the check", () => {
  test("approve refuses an entry with a parse error or an invalid ID", () => {
    const { environment, work, workGit } = setup();
    put(work, "doubled", entry("how-to").replace("summary: A summary.", "summary: A summary.\nsummary: Again."));
    put(work, "Bad_ID", entry("how-to"));
    assert.deepEqual(errorsOf(approveEntry(environment, { id: "doubled" }, TODAY)), [
      'work/doubled: duplicate frontmatter field "summary"',
    ]);
    assert.deepEqual(errorsOf(approveEntry(environment, { id: "Bad_ID" }, TODAY)), [
      'work/Bad_ID: ID "Bad_ID" is not lowercase kebab-case',
    ]);
    assertNothingWritten({ store: work, git: workGit });
  });
});

describe("approve", () => {
  test("approves a valid draft with the given date and commits it", () => {
    const { environment, work, workGit } = setup();
    put(work, "node-setup", entry("how-to"));
    const result = approveEntry(environment, { id: "node-setup" }, TODAY);
    assert.deepEqual(result, {
      shelf: "work",
      id: "node-setup",
      status: "approved",
      written: true,
      warnings: [],
      exitCode: 0,
    });
    assert.equal(
      work.entryFiles.get("entries/node-setup.md"),
      entry("how-to").replace("status: draft\ntags: setup", "status: approved\ntags: setup\nreviewed: 2026-11-17"),
    );
    assert.deepEqual(workGit.commits, [
      { file: "entries/node-setup.md", message: "📝 docs(library): approve node-setup" },
    ]);
  });

  test("refuses an invalid draft and an archived entry and writes nothing", () => {
    const { environment, work, workGit } = setup();
    put(work, "broken", entry("how-to", "draft", undefined, ["Goal"]));
    put(work, "old", entry("how-to", "archived"));
    const invalid = approveEntry(environment, { id: "broken" }, TODAY);
    assert.equal(invalid.exitCode, 3);
    assert.ok(errorsOf(invalid).includes('work/broken: missing section "Steps"'));
    assert.deepEqual(errorsOf(approveEntry(environment, { id: "old" }, TODAY)), [
      "cannot approve work/old: the entry is archived",
    ]);
    assertNothingWritten({ store: work, git: workGit });
  });
});

describe("archive", () => {
  test("archives with a replacement on the same shelf and commits it", () => {
    const { environment, work, workGit } = setup();
    put(work, "node-setup", entry("how-to", "approved", "2026-01-01"));
    put(work, "node-install", entry("how-to"));
    const result = archiveEntry(environment, { id: "node-setup", replacedBy: "node-install" });
    assert.equal(result.exitCode, 0);
    assert.equal(result.status, "archived");
    assert.equal(
      work.entryFiles.get("entries/node-setup.md"),
      entry("how-to", "archived", "2026-01-01").replace("tags: setup", "tags: setup\nreplaced-by: node-install"),
    );
    assert.deepEqual(workGit.commits, [
      { file: "entries/node-setup.md", message: "📝 docs(library): archive node-setup" },
    ]);
  });

  test("refuses a replacement on another shelf, an archived replacement, and an archived entry", () => {
    const { environment, work, workGit, privateStore } = setup();
    put(work, "node-setup", entry("how-to"));
    put(work, "old", entry("how-to", "archived"));
    put(privateStore, "private-entry", entry("how-to"));
    assert.deepEqual(errorsOf(archiveEntry(environment, { id: "node-setup", replacedBy: "private-entry" })), [
      'the replacement is not an entry on shelf "work"',
    ]);
    assert.deepEqual(errorsOf(archiveEntry(environment, { id: "node-setup", replacedBy: "private/private-entry" })), [
      'the replacement is not an entry on shelf "work"',
    ]);
    assert.deepEqual(errorsOf(archiveEntry(environment, { id: "node-setup", replacedBy: "old" })), [
      "the replacement work/old is archived",
    ]);
    assert.deepEqual(errorsOf(archiveEntry(environment, { id: "old" })), ["work/old is already archived"]);
    assertNothingWritten({ store: work, git: workGit });
  });
});

describe("shared write failures", () => {
  type Case = { name: string; run: (environment: FakeEnvironment) => WriteResult; file: string };
  const cases: Case[] = [
    {
      name: "add",
      run: (environment) =>
        addEntry(environment, stdin(entry("how-to")), { type: "how-to", id: "new-entry", shelf: "work" }),
      file: "entries/new-entry.md",
    },
    {
      name: "edit",
      run: (environment) =>
        editEntry(environment, stdin("New."), { id: "node-setup", section: "Goal", smallFix: false }),
      file: "entries/node-setup.md",
    },
    {
      name: "retype",
      run: (environment) =>
        retypeEntry(environment, stdin("# T\n\n## Facts\nA.\n\n## Source\nB.\n"), {
          id: "node-setup",
          type: "reference",
        }),
      file: "entries/node-setup.md",
    },
    {
      name: "approve",
      run: (environment) => approveEntry(environment, { id: "node-setup" }, TODAY),
      file: "entries/node-setup.md",
    },
    {
      name: "archive",
      run: (environment) => archiveEntry(environment, { id: "node-setup" }),
      file: "entries/node-setup.md",
    },
    {
      name: "tag add",
      run: (environment) => addTag(environment, { name: "billing", meaning: "Billing.", shelf: "work" }),
      file: "tags.toml",
    },
  ];

  for (const item of cases) {
    test(`${item.name} commits exactly its one file and prints no shelf path`, () => {
      const { environment, work, workGit } = setup();
      put(work, "node-setup", entry("how-to"));
      const result = item.run(environment);
      assert.equal(result.exitCode, 0, JSON.stringify(result));
      assert.deepEqual(work.writes, [item.file]);
      assert.deepEqual(
        workGit.commits.map((commit) => commit.file),
        [item.file],
      );
      assertNoPaths(result);
    });

    test(`${item.name} commits on a second run after a failed commit`, () => {
      const { environment, work, workGit } = setup();
      put(work, "node-setup", entry("how-to"));
      workGit.commitError = "hook failed";
      assert.equal(item.run(environment).exitCode, 4);
      workGit.commitError = undefined;
      // add, retype, archive, and tag add refuse a repeat with exit 3, because the change is already on the shelf.
      if (!["edit", "approve"].includes(item.name)) return;
      const second = item.run(environment);
      assert.equal(second.exitCode, 0, JSON.stringify(second));
      assert.deepEqual(
        workGit.commits.map((commit) => commit.file),
        [item.file],
      );
    });

    test(`${item.name} keeps the written file and names the failed commit`, () => {
      const { environment, work, workGit } = setup();
      put(work, "node-setup", entry("how-to"));
      workGit.commitError = "could not commit work/" + item.file + ": Author identity unknown";
      const result = item.run(environment);
      assert.equal(result.exitCode, 4);
      assert.equal(result.written, true);
      assert.deepEqual(work.writes, [item.file]);
      assert.equal(result.error?.code, "not-committed");
      assert.equal(result.error?.category, "external");
      assert.equal(
        result.error?.message,
        `commit failed; the change is written but not committed: could not commit work/${item.file}: Author identity unknown`,
      );
      assert.deepEqual(result.error?.details, {
        shelf: "work",
        id: { add: "new-entry", "tag add": "billing" }[item.name] ?? "node-setup",
        status: result.status,
      });
      assert.ok(result.status);
      assertNoPaths(result);
    });
  }
});
