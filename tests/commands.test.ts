import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { describeModule, parseArgs } from "../src/adapters/cli.ts";
import { checkLibrary } from "../src/commands/check.ts";
import { findEntries } from "../src/commands/find.ts";
import { initializeShelf } from "../src/commands/init.ts";
import { listEntries } from "../src/commands/list.ts";
import { listShelves } from "../src/commands/shelves.ts";
import { showEntry } from "../src/commands/show.ts";
import { LibraryError } from "../src/domain/errors.ts";
import { FakeEnvironment } from "./fakes/fake-environment.ts";
import { FakeGit } from "./fakes/fake-git.ts";
import { MemoryStore } from "./fakes/memory-store.ts";
import { main } from "../scripts/library.ts";

const sectionsByType: Record<string, string[]> = {
  concept: ["What it is", "How it works", "Related"],
  "how-to": ["Goal", "Prerequisites", "Steps", "Check"],
  spike: ["Question", "Answer", "Evidence", "Limits"],
  reference: ["Facts", "Source"],
  troubleshooting: ["Symptom", "Cause", "Fix"],
  contact: ["Role", "Reach", "Ask about"],
  meeting: ["Topics", "Decisions", "Actions"],
  snippet: ["Purpose", "Code", "Notes"],
};

function entry(type: string, id: string, status = "draft", reviewed?: string, extra: string[] = []): string {
  const fields = [
    `type: ${type}`,
    `summary: ${id} summary.`,
    `status: ${status}`,
    ...(reviewed ? [`reviewed: ${reviewed}`] : []),
    ...(id === "alpha" ? ["tags: setup"] : []),
    ...extra,
  ];
  return `---\n${fields.join("\n")}\n---\n\n# ${id}\n\n${sectionsByType[type].map((section) => `## ${section}\nContent.`).join("\n\n")}\n`;
}

function put(store: MemoryStore, id: string, markdown: string): void {
  store.entryFiles.set(`entries/${id}.md`, markdown);
}

const fixedDate = new Date("2026-03-31T12:00:00.000Z");

describe("shelf commands", () => {
  test("check validates entries and reports shelf labels", () => {
    const environment = new FakeEnvironment();
    const store = new MemoryStore("work");
    put(store, "good", entry("concept", "good"));
    environment.addShelf("work", "/shelves/work", store);
    assert.deepEqual(checkLibrary(environment), { result: { errors: [], warnings: [] }, exitCode: 0 });

    put(store, "broken", entry("concept", "broken", "paused"));
    const checked = checkLibrary(environment);
    assert.equal(checked.exitCode, 3);
    assert.ok(checked.result.errors.includes('work/broken: invalid status "paused"'));
  });

  test("checks tags and links only within their own shelf", () => {
    const environment = new FakeEnvironment();
    const work = new MemoryStore("work");
    const privateShelf = new MemoryStore("private");
    put(work, "cross", entry("reference", "cross", "draft", undefined, ["tags: secret"])
      .replace("## Source\nContent.", "## Source\n[Private](../../private/entries/secret.md)"));
    put(privateShelf, "secret", entry("reference", "secret"));
    privateShelf.tags.add("secret");
    environment.addShelf("work", "/shelves/work", work);
    environment.addShelf("private", "/shelves/private", privateShelf);

    const result = checkLibrary(environment);
    assert.equal(result.exitCode, 3);
    assert.ok(result.result.errors.includes('work/cross: tag "secret" is not defined on shelf work'));
    assert.ok(result.result.errors.includes('work/cross: relative entry link points to shelf private'));
  });

  test("find and list search all shelves, narrow by name, and skip missing shelves", () => {
    const environment = new FakeEnvironment();
    const work = new MemoryStore("work");
    const privateShelf = new MemoryStore("private");
    put(work, "alpha", entry("concept", "alpha"));
    put(work, "old", entry("reference", "old", "approved", "2025-01-01"));
    put(privateShelf, "alpha", entry("concept", "alpha"));
    environment.addShelf("work", "/shelves/work", work);
    environment.addShelf("private", "/shelves/private", privateShelf);
    const missing = new MemoryStore("archive");
    missing.status = "missing";
    environment.addShelf("archive", "/shelves/archive", missing);

    const all = findEntries(environment, { all: false });
    assert.deepEqual(all.entries.map((item) => `${item.shelf}/${item.id}`), ["private/alpha", "work/alpha", "work/old"]);
    assert.deepEqual(all.warnings, ["archive: shelf is missing; skipped"]);
    const narrow = findEntries(environment, { all: false, shelf: "work" });
    assert.deepEqual(narrow.entries.map((item) => `${item.shelf}/${item.id}`), ["work/alpha", "work/old"]);
    assert.deepEqual(narrow.warnings, []);

    const listed = listEntries(environment, { stale: false, months: 6 }, fixedDate);
    assert.deepEqual(listed.entries.map((item) => `${item.shelf}/${item.id}`), ["private/alpha", "work/alpha", "work/old"]);
    assert.deepEqual(listed.warnings, ["archive: shelf is missing; skipped"]);
  });

  test("list sorts missing and dated metadata and filters by origin", () => {
    const environment = new FakeEnvironment();
    const work = new MemoryStore("work");
    const privateShelf = new MemoryStore("private");
    put(work, "legacy", entry("concept", "legacy"));
    put(privateShelf, "legacy", entry("concept", "legacy"));
    put(work, "agent-old", entry("reference", "agent-old", "draft", undefined, ["created: 2026-02-01", "origin: agent"]));
    put(privateShelf, "date-tie", entry("reference", "date-tie", "draft", undefined, ["created: 2026-03-01", "origin: agent"]));
    put(work, "date-tie", entry("reference", "date-tie", "draft", undefined, ["created: 2026-03-01"]));
    put(work, "date-new", entry("reference", "date-new", "draft", undefined, ["created: 2026-03-02"]));
    environment.addShelf("work", "/shelves/work", work);
    environment.addShelf("private", "/shelves/private", privateShelf);

    const sorted = listEntries(environment, { status: "draft", stale: false, months: 6, sort: "created" }, fixedDate);
    assert.deepEqual(sorted.entries.map((item) => `${item.shelf}/${item.id}`), [
      "private/legacy", "work/legacy", "work/agent-old", "private/date-tie", "work/date-tie", "work/date-new",
    ]);
    const agents = listEntries(environment, { status: "draft", stale: false, months: 6, origin: "agent" }, fixedDate);
    assert.deepEqual(agents.entries.map((item) => `${item.shelf}/${item.id}`), ["private/date-tie", "work/agent-old"]);
  });

  test("find --contact lists the entries that name a contact, across shelves or on one", () => {
    const environment = new FakeEnvironment();
    const work = new MemoryStore("work");
    const privateShelf = new MemoryStore("private");
    put(work, "jane-doe", entry("contact", "jane-doe"));
    put(work, "max-muster", entry("contact", "max-muster"));
    put(work, "platform-sync", entry("meeting", "platform-sync", "draft", undefined, [
      "date: 2026-11-16", "contacts: jane-doe, max-muster", "attendees: Erika Muster",
    ]));
    put(work, "login-fails", entry("troubleshooting", "login-fails", "draft", undefined, ["contacts: jane-doe"]));
    put(work, "other-meeting", entry("meeting", "other-meeting", "draft", undefined, ["date: 2026-11-10", "contacts: max-muster"]));
    put(work, "jane-notes", entry("reference", "jane-notes", "draft", undefined, ["tags: jane-doe"]));
    put(privateShelf, "jane-doe", entry("contact", "jane-doe"));
    put(privateShelf, "one-on-one", entry("meeting", "one-on-one", "draft", undefined, ["date: 2026-11-12", "contacts: jane-doe"]));
    environment.addShelf("work", "/shelves/work", work);
    environment.addShelf("private", "/shelves/private", privateShelf);

    const ids = (result: ReturnType<typeof findEntries>) => result.entries.map((item) => `${item.shelf}/${item.id}`);
    assert.deepEqual(ids(findEntries(environment, { all: false, contact: "jane-doe" })), [
      "private/one-on-one", "work/login-fails", "work/platform-sync",
    ]);
    assert.deepEqual(ids(findEntries(environment, { all: false, contact: "jane-doe", shelf: "work" })), [
      "work/login-fails", "work/platform-sync",
    ]);
    assert.deepEqual(ids(findEntries(environment, { all: false, type: "meeting", contact: "max-muster" })), [
      "work/other-meeting", "work/platform-sync",
    ]);

    const shown = showEntry(environment, { id: "work/platform-sync" });
    assert.deepEqual(shown.entry?.frontmatter, {
      type: "meeting",
      summary: "platform-sync summary.",
      status: "draft",
      date: "2026-11-16",
      contacts: ["jane-doe", "max-muster"],
      attendees: ["Erika Muster"],
    });
  });

  test("list --stale leaves out meetings but keeps old contacts", () => {
    const environment = new FakeEnvironment();
    const work = new MemoryStore("work");
    put(work, "jane-doe", entry("contact", "jane-doe", "approved", "2025-03-31"));
    put(work, "platform-sync", entry("meeting", "platform-sync", "approved", "2025-03-31", ["date: 2025-03-30"]));
    environment.addShelf("work", "/shelves/work", work);
    const stale = listEntries(environment, { stale: true, months: 6 }, fixedDate);
    assert.deepEqual(stale.entries.map((item) => `${item.shelf}/${item.id}`), ["work/jane-doe"]);
  });

  test("parses list origin and created sorting and rejects unsupported values", () => {
    const options = parseArgs(["list", "--status", "draft", "--origin", "agent", "--sort", "created"]);
    assert.equal(options.origin, "agent");
    assert.equal(options.sort, "created");
    assert.throws(() => parseArgs(["list", "--origin", "owner"]), /invalid origin filter/);
    assert.throws(() => parseArgs(["list", "--sort", "id"]), /invalid sort value/);
  });

  test("parses add origin and rejects unsupported origin values", () => {
    assert.equal(parseArgs(["add", "how-to", "agent-note", "--origin", "agent"]).origin, "agent");
    assert.throws(() => parseArgs(["add", "how-to", "agent-note", "--origin", "owner"]), /invalid origin/);
  });

  test("find accepts --contact and the new types", () => {
    const options = parseArgs(["find", "--contact", "jane-doe", "--type", "snippet"]);
    assert.equal(options.contact, "jane-doe");
    assert.equal(options.type, "snippet");
    for (const type of ["contact", "meeting", "snippet"]) assert.equal(parseArgs(["find", "--type", type]).type, type);
    assert.throws(() => parseArgs(["list", "--contact", "jane-doe"]), /unknown option for list: --contact/);
    assert.equal(parseArgs(["retype", "node-setup", "meeting", "--date", "2026-11-16"]).date, "2026-11-16");
    assert.throws(() => parseArgs(["find", "--date", "2026-11-16"]), /unknown option for find: --date/);
  });

  test("show resolves bare, qualified, and ambiguous IDs", () => {
    const environment = new FakeEnvironment();
    const work = new MemoryStore("work");
    const privateShelf = new MemoryStore("private");
    put(work, "same", entry("reference", "work entry"));
    put(privateShelf, "same", entry("reference", "private entry"));
    put(work, "unique", entry("reference", "unique"));
    environment.addShelf("work", "/shelves/work", work);
    environment.addShelf("private", "/shelves/private", privateShelf);

    assert.equal(showEntry(environment, { id: "unique" }).entry?.shelf, "work");
    assert.deepEqual(showEntry(environment, { id: "same" }), {
      warnings: [],
      error: new LibraryError("ambiguous-entry", 'ambiguous entry ID "same"; use one of: work/same, private/same', {
        matches: ["work/same", "private/same"],
      }),
      exitCode: 1,
    });
    assert.equal(showEntry(environment, { id: "private/same" }).entry?.shelf, "private");
  });

  test("unknown shelf filters name registered shelves and no shelves return empty results", () => {
    const environment = new FakeEnvironment();
    environment.addShelf("work");
    const unknown = findEntries(environment, { all: false, shelf: "private" });
    assert.equal(unknown.exitCode, 2);
    assert.deepEqual(unknown.error, new LibraryError("shelf-not-found", 'unknown shelf "private"; registered shelves: work', {
      shelf: "private",
      registered: ["work"],
    }));

    const empty = new FakeEnvironment();
    assert.deepEqual(findEntries(empty, { all: false }).entries, []);
    assert.deepEqual(listEntries(empty, { stale: false, months: 6 }, fixedDate).entries, []);
    assert.deepEqual(checkLibrary(empty).result, {
      errors: [],
      warnings: ["no shelves; create one with `init <name> <path>`"],
    });
  });

  test("check fails for a missing shelf and shelves reports status and counts", () => {
    const environment = new FakeEnvironment();
    const work = new MemoryStore("work");
    put(work, "one", entry("reference", "one"));
    const missing = new MemoryStore("private");
    missing.status = "missing";
    const notGit = new MemoryStore("notes");
    notGit.status = "not-git";
    environment.addShelf("work", "/shelves/work", work);
    environment.addShelf("private", "/shelves/private", missing);
    environment.addShelf("notes", "/shelves/notes", notGit);
    environment.registry.state.default = "work";

    const checked = checkLibrary(environment);
    assert.equal(checked.exitCode, 3);
    assert.deepEqual(checked.result.errors, ["private: shelf is missing", "notes: shelf is not a Git repository"]);
    assert.deepEqual(listShelves(environment).shelves, [
      { name: "work", default: true, entries: 1, status: "ok", inside_library_root: false },
      { name: "private", default: false, entries: 0, status: "missing", inside_library_root: false },
      { name: "notes", default: false, entries: 0, status: "not a Git repository", inside_library_root: false },
    ]);
  });

  test("shelves flags a shelf registered inside the Library root and keeps it usable", () => {
    const environment = new FakeEnvironment();
    const inside = new MemoryStore("inside");
    put(inside, "alpha", entry("how-to", "alpha"));
    environment.addShelf("outside", "/shelves/outside");
    environment.addShelf("inside", "/library/local/inside", inside);
    assert.deepEqual(listShelves(environment).shelves.map((shelf) => [shelf.name, shelf.inside_library_root]), [
      ["outside", false],
      ["inside", true],
    ]);
    assert.deepEqual(findEntries(environment, { all: false, shelf: "inside" }).entries.map((found) => found.id), ["alpha"]);
  });

  test("init creates missing parts and keeps a second run unchanged", () => {
    const environment = new FakeEnvironment();
    const store = new MemoryStore("work");
    store.status = "missing";
    store.entriesFolderExists = false;
    store.tagsFileExists = false;
    const git = new FakeGit(false);
    environment.stores.set("work", store);
    environment.repositories.set("work", git);

    const created = initializeShelf(environment, { name: "work", path: "/tmp/work", makeDefault: false });
    assert.deepEqual(created, {
      shelf: "work",
      created: ["Git repository for shelf \"work\"", "entries folder on shelf \"work\"", "starter tags for shelf \"work\""],
      exitCode: 0,
      alreadyRegistered: false,
    });
    assert.equal(environment.registry.state.default, "work");
    const second = initializeShelf(environment, { name: "work", path: "/tmp/work", makeDefault: false });
    assert.deepEqual(second.created, []);
    assert.equal(second.alreadyRegistered, true);
  });

  test("init registers an existing Git shelf without creating files", () => {
    const environment = new FakeEnvironment();
    const store = new MemoryStore("work");
    store.entriesFolderExists = false;
    store.tagsFileExists = false;
    const git = new FakeGit(true);
    environment.stores.set("work", store);
    environment.repositories.set("work", git);

    const result = initializeShelf(environment, { name: "work", path: "/tmp/work", makeDefault: false });
    assert.deepEqual(result.created, []);
    assert.equal(store.createEntriesFolderCalls, 0);
    assert.equal(store.copyStarterTagsCalls, 0);
    assert.equal(environment.registry.state.shelves.get("work"), "/tmp/work");
  });

  test("init rejects bad names, duplicate names, duplicate paths, and unsafe paths", () => {
    const cases = [
      { name: "Work", path: "/tmp/work" },
      { name: "work", path: "/tmp/other", seed: [["work", "/tmp/work"]] as const },
      { name: "private", path: "/tmp/work", seed: [["work", "/tmp/work"]] as const },
      { name: "private", path: "/library/src/x" },
      { name: "private", path: "/library" },
      { name: "private", path: "/library/local/work" },
    ];
    for (const item of cases) {
      const environment = new FakeEnvironment();
      for (const [name, path] of item.seed ?? []) environment.registry.state.shelves.set(name, path);
      const before = environment.registry.read();
      const result = initializeShelf(environment, { name: item.name, path: item.path, makeDefault: false });
      assert.equal(result.exitCode, item.name === "Work" ? 1 : 3);
      assert.equal(result.error?.code, item.name === "Work" ? "usage" : "refused");
      if (item.path.startsWith("/library")) assert.equal(result.error?.message, "a shelf must not lie inside the Library root");
      assert.equal(environment.registry.registerCalls, 0);
      assert.deepEqual(environment.registry.read(), before);
      assert.equal(environment.stores.size, 0);
    }
  });

  test("init without a path fails with usage, names <path>, and changes nothing", () => {
    for (const json of [false, true]) {
      const environment = new FakeEnvironment();
      const lines: string[] = [];
      const originalLog = console.log;
      const originalError = console.error;
      console.log = (...values: unknown[]) => lines.push(values.map(String).join(" "));
      console.error = (...values: unknown[]) => lines.push(values.map(String).join(" "));
      let exitCode: number;
      try {
        exitCode = main(json ? ["init", "work", "--json"] : ["init", "work"], "/library", new Date(), { readStdin: () => "" }, environment);
      } finally {
        console.log = originalLog;
        console.error = originalError;
      }
      assert.equal(exitCode, 1);
      const output = lines.join("\n");
      if (json) assert.equal(JSON.parse(output).error.code, "usage");
      assert.match(output, /<path>/);
      assert.equal(environment.registry.registerCalls, 0);
      assert.equal(environment.registry.state.shelves.size, 0);
      assert.equal(environment.stores.size, 0);
      assert.equal(environment.repositories.size, 0);
    }
    assert.throws(() => parseArgs(["init", "work"]), (error: unknown) => error instanceof LibraryError && error.code === "usage");
  });

  test("describe lists the init name and path as required", () => {
    const init = describeModule({ module: "library", version: "0.0.0" }).commands.find((command) => command.name === "init")!;
    assert.equal(init.usage, "<name> <path> [--default]");
    assert.equal(init.arguments.minItems, 2);
    assert.equal(init.arguments.maxItems, 2);
  });

  test("init does not register a shelf when creation fails", () => {
    const environment = new FakeEnvironment();
    const store = new MemoryStore("work");
    store.entriesFolderExists = false;
    store.tagsFileExists = false;
    store.starterTagsAvailable = false;
    environment.stores.set("work", store);
    environment.repositories.set("work", new FakeGit(false));

    const result = initializeShelf(environment, { name: "work", path: "/tmp/work", makeDefault: false });
    assert.equal(result.exitCode, 4);
    assert.equal(result.error?.code, "external");
    assert.deepEqual(result.error?.details, { shelf: "work", created: result.created });
    assert.equal(environment.registry.state.shelves.has("work"), false);
    assert.deepEqual(result.created, ["Git repository for shelf \"work\"", "entries folder on shelf \"work\""]);
  });
});

describe("shelf sync with fakes", () => {
  const minutes = (count: number) => count * 60 * 1000;

  test("a read syncs due shelves, skips the rest, and warns for a shelf without a remote", () => {
    const environment = new FakeEnvironment();
    environment.addShelf("work");
    environment.addShelf("private", "/shelves/private", new MemoryStore("private"), new FakeGit(true), null);
    const work = environment.repositories.get("work")!;
    const privateGit = environment.repositories.get("private")!;

    const first = findEntries(environment, { all: false });
    assert.deepEqual(first.warnings, [
      "private: shelf has no remote and is not synced; add one with `library shelf remote private <url>`",
    ]);
    assert.deepEqual([work.fetchCalls, work.pushCalls, privateGit.fetchCalls], [1, 1, 0]);

    environment.clock.time += minutes(14);
    listEntries(environment, { stale: false, months: 6 }, fixedDate);
    assert.equal(work.fetchCalls, 1, "a read within the interval does not sync");

    environment.clock.time += minutes(1);
    showEntry(environment, { id: "missing" });
    assert.equal(work.fetchCalls, 2, "a due read syncs again");

    environment.syncIntervalMs = 0;
    checkLibrary(environment);
    checkLibrary(environment);
    assert.equal(work.fetchCalls, 4, "interval 0 syncs on every read");
  });

  test("a failed sync warns with the shelf name and keeps the read going", () => {
    const environment = new FakeEnvironment();
    const store = new MemoryStore("work");
    put(store, "alpha", entry("how-to", "alpha"));
    environment.addShelf("work", "/shelves/work", store);
    const git = environment.repositories.get("work")!;
    git.fetchError = "could not reach the remote of shelf work";

    const found = findEntries(environment, { all: false });
    assert.equal(found.exitCode, 0);
    assert.deepEqual(found.entries.map((item) => item.id), ["alpha"]);
    assert.deepEqual(found.warnings, ["work: sync failed; the local shelf is kept as it is: could not reach the remote of shelf work"]);
    assert.equal(git.pushCalls, 0, "no push after a failed pull");
  });
});
