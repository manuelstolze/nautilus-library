import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parseArgs } from "../src/adapters/cli.ts";
import { checkLibrary } from "../src/commands/check.ts";
import { findEntries } from "../src/commands/find.ts";
import { listEntries } from "../src/commands/list.ts";
import { cloneShelf } from "../src/commands/shelf-clone.ts";
import { createShelf } from "../src/commands/shelf-create.ts";
import { listShelves } from "../src/commands/shelf-list.ts";
import { setShelfRemote } from "../src/commands/shelf-remote.ts";
import { syncShelves } from "../src/commands/shelf-sync.ts";
import { noRemoteWarning } from "../src/domain/shelf.ts";
import { showEntry } from "../src/commands/show.ts";
import { LibraryError } from "../src/domain/errors.ts";
import { FakeEnvironment } from "./fakes/fake-environment.ts";
import { FakeGit } from "./fakes/fake-git.ts";
import { MemoryStore } from "./fakes/memory-store.ts";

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
    put(
      work,
      "cross",
      entry("reference", "cross", "draft", undefined, ["tags: secret"]).replace(
        "## Source\nContent.",
        "## Source\n[Private](../../private/entries/secret.md)",
      ),
    );
    put(privateShelf, "secret", entry("reference", "secret"));
    privateShelf.tags.add("secret");
    environment.addShelf("work", "/shelves/work", work);
    environment.addShelf("private", "/shelves/private", privateShelf);

    const result = checkLibrary(environment);
    assert.equal(result.exitCode, 3);
    assert.ok(result.result.errors.includes('work/cross: tag "secret" is not defined on shelf work'));
    assert.ok(result.result.errors.includes("work/cross: relative entry link points to shelf private"));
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
    assert.deepEqual(
      all.entries.map((item) => `${item.shelf}/${item.id}`),
      ["private/alpha", "work/alpha", "work/old"],
    );
    assert.deepEqual(all.warnings, ["archive: shelf is missing; skipped"]);
    const narrow = findEntries(environment, { all: false, shelf: "work" });
    assert.deepEqual(
      narrow.entries.map((item) => `${item.shelf}/${item.id}`),
      ["work/alpha", "work/old"],
    );
    assert.deepEqual(narrow.warnings, []);

    const listed = listEntries(environment, { stale: false, months: 6 }, fixedDate);
    assert.deepEqual(
      listed.entries.map((item) => `${item.shelf}/${item.id}`),
      ["private/alpha", "work/alpha", "work/old"],
    );
    assert.deepEqual(listed.warnings, ["archive: shelf is missing; skipped"]);
  });

  test("list sorts missing and dated metadata and filters by origin", () => {
    const environment = new FakeEnvironment();
    const work = new MemoryStore("work");
    const privateShelf = new MemoryStore("private");
    put(work, "legacy", entry("concept", "legacy"));
    put(privateShelf, "legacy", entry("concept", "legacy"));
    put(
      work,
      "agent-old",
      entry("reference", "agent-old", "draft", undefined, ["created: 2026-02-01", "origin: agent"]),
    );
    put(
      privateShelf,
      "date-tie",
      entry("reference", "date-tie", "draft", undefined, ["created: 2026-03-01", "origin: agent"]),
    );
    put(work, "date-tie", entry("reference", "date-tie", "draft", undefined, ["created: 2026-03-01"]));
    put(work, "date-new", entry("reference", "date-new", "draft", undefined, ["created: 2026-03-02"]));
    environment.addShelf("work", "/shelves/work", work);
    environment.addShelf("private", "/shelves/private", privateShelf);

    const sorted = listEntries(environment, { status: "draft", stale: false, months: 6, sort: "created" }, fixedDate);
    assert.deepEqual(
      sorted.entries.map((item) => `${item.shelf}/${item.id}`),
      ["private/legacy", "work/legacy", "work/agent-old", "private/date-tie", "work/date-tie", "work/date-new"],
    );
    const agents = listEntries(environment, { status: "draft", stale: false, months: 6, origin: "agent" }, fixedDate);
    assert.deepEqual(
      agents.entries.map((item) => `${item.shelf}/${item.id}`),
      ["private/date-tie", "work/agent-old"],
    );
  });

  test("find --contact lists the entries that name a contact, across shelves or on one", () => {
    const environment = new FakeEnvironment();
    const work = new MemoryStore("work");
    const privateShelf = new MemoryStore("private");
    put(work, "jane-doe", entry("contact", "jane-doe"));
    put(work, "max-muster", entry("contact", "max-muster"));
    put(
      work,
      "platform-sync",
      entry("meeting", "platform-sync", "draft", undefined, [
        "date: 2026-11-16",
        "contacts: jane-doe, max-muster",
        "attendees: Erika Muster",
      ]),
    );
    put(work, "login-fails", entry("troubleshooting", "login-fails", "draft", undefined, ["contacts: jane-doe"]));
    put(
      work,
      "other-meeting",
      entry("meeting", "other-meeting", "draft", undefined, ["date: 2026-11-10", "contacts: max-muster"]),
    );
    put(work, "jane-notes", entry("reference", "jane-notes", "draft", undefined, ["tags: jane-doe"]));
    put(privateShelf, "jane-doe", entry("contact", "jane-doe"));
    put(
      privateShelf,
      "one-on-one",
      entry("meeting", "one-on-one", "draft", undefined, ["date: 2026-11-12", "contacts: jane-doe"]),
    );
    environment.addShelf("work", "/shelves/work", work);
    environment.addShelf("private", "/shelves/private", privateShelf);

    const ids = (result: ReturnType<typeof findEntries>) => result.entries.map((item) => `${item.shelf}/${item.id}`);
    assert.deepEqual(ids(findEntries(environment, { all: false, contact: "jane-doe" })), [
      "private/one-on-one",
      "work/login-fails",
      "work/platform-sync",
    ]);
    assert.deepEqual(ids(findEntries(environment, { all: false, contact: "jane-doe", shelf: "work" })), [
      "work/login-fails",
      "work/platform-sync",
    ]);
    assert.deepEqual(ids(findEntries(environment, { all: false, type: "meeting", contact: "max-muster" })), [
      "work/other-meeting",
      "work/platform-sync",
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
    assert.deepEqual(
      stale.entries.map((item) => `${item.shelf}/${item.id}`),
      ["work/jane-doe"],
    );
  });

  test("parses list origin and created sorting and rejects unsupported values", () => {
    const options = parseArgs(["list", "--status", "draft", "--origin", "agent", "--sort", "created"]);
    assert.equal(options.origin, "agent");
    assert.equal(options.sort, "created");
    assert.throws(() => parseArgs(["list", "--origin", "owner"]), /invalid origin filter/);
    assert.throws(() => parseArgs(["list", "--sort", "id"]), /invalid sort value/);
  });

  test("parses add origin and rejects unsupported origin values", () => {
    assert.equal(parseArgs(["add", "how-to", "agent-note", "--shelf", "work", "--origin", "agent"]).origin, "agent");
    assert.throws(
      () => parseArgs(["add", "how-to", "agent-note", "--shelf", "work", "--origin", "owner"]),
      /invalid origin/,
    );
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
    assert.deepEqual(
      unknown.error,
      new LibraryError("shelf-not-found", 'unknown shelf "private"; registered shelves: work', {
        shelf: "private",
        registered: ["work"],
      }),
    );

    const empty = new FakeEnvironment();
    assert.deepEqual(findEntries(empty, { all: false }).entries, []);
    assert.deepEqual(listEntries(empty, { stale: false, months: 6 }, fixedDate).entries, []);
    assert.deepEqual(checkLibrary(empty).result, {
      errors: [],
      warnings: ["no shelves; create one with `library shelf create <name> --path <path> --remote <url>`"],
    });
  });

  test("check fails for a missing shelf and shelf list reports status, counts, and remotes", () => {
    const environment = new FakeEnvironment();
    const work = new MemoryStore("work");
    put(work, "one", entry("reference", "one"));
    const missing = new MemoryStore("private");
    missing.status = "missing";
    const notGit = new MemoryStore("notes");
    notGit.status = "not-git";
    environment.addShelf("work", "/shelves/work", work);
    environment.addShelf("private", "/shelves/private", missing, new FakeGit(false), null);
    environment.addShelf("notes", "/shelves/notes", notGit, new FakeGit(false));

    const checked = checkLibrary(environment);
    assert.equal(checked.exitCode, 3);
    assert.deepEqual(checked.result.errors, ["private: shelf is missing", "notes: shelf is not a Git repository"]);
    const listed = listShelves(environment);
    assert.deepEqual(listed.shelves, [
      { name: "work", path: "/shelves/work", entries: 1, status: "ok", has_remote: true, inside_library_root: false },
      {
        name: "private",
        path: "/shelves/private",
        entries: 0,
        status: "missing",
        has_remote: false,
        inside_library_root: false,
      },
      {
        name: "notes",
        path: "/shelves/notes",
        entries: 0,
        status: "not a Git repository",
        has_remote: true,
        inside_library_root: false,
      },
    ]);
    assert.deepEqual(listed.warnings, [noRemoteWarning("private")]);
  });

  test("shelf list flags a shelf registered inside the Library root and keeps it usable", () => {
    const environment = new FakeEnvironment();
    const inside = new MemoryStore("inside");
    put(inside, "alpha", entry("how-to", "alpha"));
    environment.addShelf("outside", "/shelves/outside");
    environment.addShelf("inside", "/library/local/inside", inside);
    assert.deepEqual(
      listShelves(environment).shelves.map((shelf) => [shelf.name, shelf.inside_library_root]),
      [
        ["outside", false],
        ["inside", true],
      ],
    );
    assert.deepEqual(
      findEntries(environment, { all: false, shelf: "inside" }).entries.map((found) => found.id),
      ["alpha"],
    );
  });
});

describe("shelf commands", () => {
  function newShelf(environment: FakeEnvironment, name = "work"): { store: MemoryStore; git: FakeGit } {
    const store = new MemoryStore(name);
    store.status = "missing";
    store.entriesFolderExists = false;
    store.tagsFileExists = false;
    const git = new FakeGit(false);
    environment.stores.set(name, store);
    environment.repositories.set(name, git);
    return { store, git };
  }

  test("create makes the missing parts, commits the starter tags, sets origin, pushes, and keeps a second run unchanged", () => {
    const environment = new FakeEnvironment();
    const { git } = newShelf(environment);

    const created = createShelf(environment, { name: "work", path: "/tmp/work", remote: "/srv/work.git" });
    assert.deepEqual(created, {
      shelf: "work",
      created: ['Git repository for shelf "work"', 'entries folder on shelf "work"', 'starter tags for shelf "work"'],
      alreadyRegistered: false,
      warnings: [],
      exitCode: 0,
    });
    assert.deepEqual(environment.registry.state.shelves.get("work"), { path: "/tmp/work", remote: "/srv/work.git" });
    assert.deepEqual(git.commits, [{ file: "tags.toml", message: "🎉 chore(library): start shelf work" }]);
    assert.equal(git.origin, "/srv/work.git");
    assert.equal(git.pushCalls, 1);
    assert.equal(environment.syncState.lastAttempt("work"), environment.clock.time);

    const second = createShelf(environment, { name: "work", path: "/tmp/work", remote: "/srv/work.git" });
    assert.deepEqual(second.created, []);
    assert.equal(second.alreadyRegistered, true);
    assert.equal(git.commits.length, 1);
  });

  test("create only registers and connects a path that already holds a Git repository", () => {
    const environment = new FakeEnvironment();
    const store = new MemoryStore("work");
    store.entriesFolderExists = false;
    store.tagsFileExists = false;
    const git = new FakeGit(true);
    environment.stores.set("work", store);
    environment.repositories.set("work", git);

    const result = createShelf(environment, { name: "work", path: "/tmp/work", remote: "git@host:work.git" });
    assert.deepEqual(result.created, []);
    assert.equal(store.createEntriesFolderCalls, 0);
    assert.equal(store.copyStarterTagsCalls, 0);
    assert.deepEqual(git.commits, []);
    assert.equal(git.origin, "git@host:work.git");
    assert.deepEqual(environment.registry.state.shelves.get("work"), {
      path: "/tmp/work",
      remote: "git@host:work.git",
    });
  });

  test("create rolls back setup and returns the Git commit error", () => {
    const environment = new FakeEnvironment();
    const { store, git } = newShelf(environment);
    git.commitError = "Author identity unknown: unable to auto-detect email address";

    const result = createShelf(environment, { name: "work", path: "/tmp/work", remote: "/srv/work.git" });
    assert.equal(result.exitCode, 4);
    assert.equal(result.error?.code, "external");
    assert.match(result.error?.message ?? "", /Author identity unknown/);
    assert.match(result.error?.message ?? "", /git config user\.name/);
    assert.match(result.error?.message ?? "", /git config user\.email/);
    assert.equal(store.tagsFileExists, false);
    assert.equal(store.entriesFolderExists, false);
    assert.equal(git.repository, false);
    assert.equal(git.origin, undefined);
    assert.equal(git.pushCalls, 0);
    assert.equal(environment.registry.state.shelves.has("work"), false);
  });

  test("create succeeds on the same arguments after a failed commit is fixed", () => {
    const environment = new FakeEnvironment();
    const { store, git } = newShelf(environment);
    git.commitError = "fatal: commit failed";
    const options = { name: "work", path: "/tmp/work", remote: "/srv/work.git" };

    const failed = createShelf(environment, options);
    assert.equal(failed.exitCode, 4);
    assert.equal(environment.registry.state.shelves.has("work"), false);
    assert.equal(git.origin, undefined);

    git.commitError = undefined;
    const retried = createShelf(environment, options);
    assert.equal(retried.exitCode, 0);
    assert.equal(store.tagsFileExists, true);
    assert.deepEqual(git.commits, [{ file: "tags.toml", message: "🎉 chore(library): start shelf work" }]);
    assert.equal(git.origin, "/srv/work.git");
    assert.equal(environment.registry.state.shelves.get("work")?.remote, "/srv/work.git");
    assert.equal(git.pushCalls, 1);
  });

  test("create preserves a pre-existing entries folder and its files after a commit failure", () => {
    const environment = new FakeEnvironment();
    const { store, git } = newShelf(environment);
    const existing = "pre-existing notes\n";
    store.entriesFolderExists = true;
    store.entryFiles.set("entries/keep.md", existing);
    git.commitError = "fatal: commit failed";

    const result = createShelf(environment, { name: "work", path: "/tmp/work", remote: "/srv/work.git" });
    assert.equal(result.exitCode, 4);
    assert.equal(store.entriesFolderExists, true);
    assert.equal(store.entryFiles.get("entries/keep.md"), existing);
    assert.equal(store.tagsFileExists, false);
    assert.equal(git.repository, false);
    assert.equal(environment.registry.state.shelves.has("work"), false);
  });

  test("create names every part left when cleanup fails", () => {
    const environment = new FakeEnvironment();
    const { store, git } = newShelf(environment);
    git.commitError = "fatal: commit failed";
    store.removeStarterTagsError = "cannot remove tags";
    store.removeEntriesFolderError = "cannot remove entries";
    git.removeRepositoryError = "cannot remove repository";

    const result = createShelf(environment, { name: "work", path: "/tmp/work", remote: "/srv/work.git" });
    assert.equal(result.exitCode, 4);
    assert.match(result.error?.message ?? "", /left behind: starter tags:/);
    assert.match(result.error?.message ?? "", /entries folder:/);
    assert.match(result.error?.message ?? "", /Git repository:/);
    assert.equal(store.tagsFileExists, true);
    assert.equal(store.entriesFolderExists, true);
    assert.equal(git.repository, true);
    assert.equal(git.origin, undefined);
    assert.equal(environment.registry.state.shelves.has("work"), false);
  });

  test("create warns when the first push fails, and the shelf stays registered", () => {
    const environment = new FakeEnvironment();
    const { git } = newShelf(environment);
    git.pushError = "could not push shelf work: rejected";
    const result = createShelf(environment, { name: "work", path: "/tmp/work", remote: "/srv/work.git" });
    assert.equal(result.exitCode, 0);
    assert.deepEqual(result.warnings, [
      "work: sync failed; the local shelf is kept as it is: could not push shelf work: rejected",
    ]);
    assert.equal(environment.registry.state.shelves.has("work"), true);
  });

  test("create rejects bad names, duplicate names, duplicate paths, unsafe paths, and bad remotes", () => {
    const seed = [["work", { path: "/tmp/work", remote: null }]] as const;
    const cases = [
      { name: "Work", path: "/tmp/work", code: "usage" },
      { name: "work", path: "/tmp/other", seed, code: "refused" },
      { name: "private", path: "/tmp/work", seed, code: "refused" },
      { name: "private", path: "/library/src/x", code: "refused" },
      { name: "private", path: "/library", code: "refused" },
      { name: "private", path: "/library/local/work", code: "refused" },
      { name: "private", path: "/tmp/private", remote: "--upload-pack=x", code: "usage" },
      { name: "private", path: "/tmp/private", remote: "", code: "usage" },
    ];
    for (const item of cases) {
      const environment = new FakeEnvironment();
      for (const [name, registration] of item.seed ?? [])
        environment.registry.state.shelves.set(name, { ...registration });
      const before = environment.registry.read();
      const result = createShelf(environment, {
        name: item.name,
        path: item.path,
        remote: item.remote ?? "/srv/x.git",
      });
      assert.equal(result.error?.code, item.code, JSON.stringify(item));
      assert.equal(result.exitCode, item.code === "usage" ? 1 : 3);
      if (item.path.startsWith("/library"))
        assert.equal(result.error?.message, "a shelf must not lie inside the Library root");
      assert.equal(environment.registry.registerCalls, 0);
      assert.deepEqual(environment.registry.read(), before);
      assert.equal(environment.stores.size, 0);
    }
  });

  test("create does not register a shelf when creation fails", () => {
    const environment = new FakeEnvironment();
    const { store } = newShelf(environment);
    store.starterTagsAvailable = false;

    const result = createShelf(environment, { name: "work", path: "/tmp/work", remote: "/srv/work.git" });
    assert.equal(result.exitCode, 4);
    assert.equal(result.error?.code, "external");
    assert.deepEqual(result.error?.details, { shelf: "work", created: result.created });
    assert.equal(environment.registry.state.shelves.has("work"), false);
    assert.deepEqual(result.created, ['Git repository for shelf "work"', 'entries folder on shelf "work"']);
  });

  test("clone registers the shelf with its remote and refuses a path that is not empty", () => {
    const environment = new FakeEnvironment();
    const { git } = newShelf(environment);
    const cloned = cloneShelf(environment, { name: "work", path: "/tmp/work", remote: "/srv/work.git" });
    assert.equal(cloned.exitCode, 0);
    assert.deepEqual(git.clones, ["/srv/work.git"]);
    assert.deepEqual(environment.registry.state.shelves.get("work"), { path: "/tmp/work", remote: "/srv/work.git" });

    const other = new FakeEnvironment();
    newShelf(other).git.notEmpty = true;
    const refused = cloneShelf(other, { name: "work", path: "/tmp/work", remote: "/srv/work.git" });
    assert.equal(refused.error?.code, "refused");
    assert.equal(refused.exitCode, 3);
    assert.equal(other.registry.state.shelves.size, 0);
  });

  test("remote records the URL and sets origin, and the no-remote warning is gone", () => {
    const environment = new FakeEnvironment();
    environment.addShelf("private", "/shelves/private", new MemoryStore("private"), new FakeGit(true), null);
    const git = environment.repositories.get("private")!;
    assert.deepEqual(findEntries(environment, { all: false }).warnings, [noRemoteWarning("private")]);

    const set = setShelfRemote(environment, { name: "private", url: "/srv/private.git" });
    assert.equal(set.exitCode, 0);
    assert.equal(git.origin, "/srv/private.git");
    assert.equal(environment.registry.state.shelves.get("private")?.remote, "/srv/private.git");
    assert.deepEqual(findEntries(environment, { all: false }).warnings, []);

    setShelfRemote(environment, { name: "private", url: "/srv/other.git" });
    assert.equal(git.origin, "/srv/other.git");
    assert.equal(setShelfRemote(environment, { name: "unknown", url: "/srv/x.git" }).error?.code, "shelf-not-found");
  });

  test("sync syncs one shelf or every shelf with a remote, and reports failures as warnings", () => {
    const environment = new FakeEnvironment();
    environment.addShelf("work");
    environment.addShelf("notes");
    environment.addShelf("private", "/shelves/private", new MemoryStore("private"), new FakeGit(true), null);
    environment.repositories.get("notes")!.pushError = "could not push shelf notes: rejected";

    assert.deepEqual(syncShelves(environment, { name: "work" }), {
      shelves: [{ name: "work", synced: true }],
      warnings: [],
      exitCode: 0,
    });
    const all = syncShelves(environment, {});
    assert.deepEqual(all.shelves, [
      { name: "work", synced: true },
      { name: "notes", synced: false },
    ]);
    assert.deepEqual(all.warnings, [
      "notes: sync failed; the local shelf is kept as it is: could not push shelf notes: rejected",
      noRemoteWarning("private"),
    ]);
    assert.equal(environment.repositories.get("work")!.fetchCalls, 2);
    assert.equal(syncShelves(environment, { name: "unknown" }).error?.code, "shelf-not-found");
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
    assert.deepEqual(
      found.entries.map((item) => item.id),
      ["alpha"],
    );
    assert.deepEqual(found.warnings, [
      "work: sync failed; the local shelf is kept as it is: could not reach the remote of shelf work",
    ]);
    assert.equal(git.pushCalls, 0, "no push after a failed pull");
  });
});
