import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkLibrary } from "../src/commands/check.ts";
import { findEntries } from "../src/commands/find.ts";
import { initializeLibrary } from "../src/commands/init.ts";
import { listEntries } from "../src/commands/list.ts";
import { MemoryStore } from "./fakes/memory-store.ts";
import { FakeGit } from "./fakes/fake-git.ts";

const sectionsByType: Record<string, string[]> = {
  concept: ["What it is", "How it works", "Related"],
  "how-to": ["Goal", "Prerequisites", "Steps", "Check"],
  spike: ["Question", "Answer", "Evidence", "Limits"],
  reference: ["Facts", "Source"],
  troubleshooting: ["Symptom", "Cause", "Fix"],
};

function entry(type: string, id: string, status = "draft", reviewed?: string): string {
  const fields = [
    `type: ${type}`,
    `summary: ${id} summary.`,
    `status: ${status}`,
    ...(reviewed ? [`reviewed: ${reviewed}`] : []),
    ...(id === "alpha" ? ["tags: setup"] : []),
  ];
  return `---\n${fields.join("\n")}\n---\n\n# ${id}\n\n${sectionsByType[type].map((section) => `## ${section}\nContent.`).join("\n\n")}\n`;
}

function put(store: MemoryStore, id: string, markdown: string, folder = "data/entries"): void {
  store.entryFiles.set(`${folder}/${id}.md`, markdown);
}

describe("command use cases", () => {
  test("check returns a clean result and reports errors", () => {
    const store = new MemoryStore();
    put(store, "good", entry("concept", "good"));
    const dependencies = { store, git: new FakeGit() };
    assert.deepEqual(checkLibrary(dependencies), { result: { errors: [], warnings: [] }, exitCode: 0 });

    put(store, "broken", entry("concept", "broken", "paused"));
    const checked = checkLibrary(dependencies);
    assert.equal(checked.exitCode, 1);
    assert.ok(checked.result.errors.includes('data/entries/broken.md: invalid status "paused"'));
  });

  test("check warns when data is missing or is not in a Git repository", () => {
    const missing = new MemoryStore();
    missing.hasData = false;
    missing.hasGit = false;
    const missingResult = checkLibrary({ store: missing, git: new FakeGit(false) });
    assert.deepEqual(missingResult.result.warnings, [
      "data/ not found; the Library has no data. Set it up with: npm run library -- init",
    ]);

    const unversioned = new MemoryStore();
    unversioned.hasGit = false;
    const unversionedResult = checkLibrary({ store: unversioned, git: new FakeGit(false) });
    assert.deepEqual(unversionedResult.result.warnings, [
      "data/ is not a Git repository; approvals cannot be committed. Set it up with: npm run library -- init",
    ]);
  });

  test("find applies filters and hides archived entries by default", () => {
    const store = new MemoryStore();
    put(store, "alpha", entry("concept", "alpha"));
    put(store, "archived", entry("reference", "archived", "archived"));
    put(store, "other", entry("reference", "other"));
    const dependencies = { store, git: new FakeGit() };

    const filtered = findEntries(dependencies, { all: false, tag: "setup" });
    assert.deepEqual(filtered.entries.map((item) => item.id), ["alpha"]);
    const includingArchived = findEntries(dependencies, { all: true });
    assert.deepEqual(includingArchived.entries.map((item) => item.id), ["alpha", "archived", "other"]);
  });

  test("list checks staleness at a month end with a fixed date", () => {
    const store = new MemoryStore();
    put(store, "old-approved", entry("reference", "old-approved", "approved", "2025-12-30"));
    put(store, "boundary-approved", entry("reference", "boundary-approved", "approved", "2025-12-31"));
    put(store, "draft", entry("reference", "draft", "draft", "2025-10-01"));
    const result = listEntries(
      { store, git: new FakeGit() },
      { stale: true, months: 3 },
      new Date("2026-03-31T12:00:00.000Z"),
    );
    assert.deepEqual(result.entries.map((item) => item.id), ["old-approved"]);
  });

  test("init creates each missing part and does nothing when already set up", () => {
    const store = new MemoryStore();
    store.hasData = false;
    store.hasGit = false;
    store.entriesFolderExists = false;
    store.tagsFileExists = false;
    const git = new FakeGit(false);
    const created = initializeLibrary({ store, git });
    assert.deepEqual(created, {
      created: ["data/.git", "data/entries/", "data/tags.toml"],
      errors: [],
      exitCode: 0,
    });
    assert.equal(git.initCalls, 1);

    const readyStore = new MemoryStore();
    const ready = initializeLibrary({ store: readyStore, git: new FakeGit(true) });
    assert.deepEqual(ready, { created: [], errors: [], exitCode: 0 });
  });

  test("init stops before creating folders and tags when Git setup fails", () => {
    const store = new MemoryStore();
    store.entriesFolderExists = false;
    store.tagsFileExists = false;
    const git = new FakeGit(false);
    git.initError = "could not run git init: denied";

    const result = initializeLibrary({ store, git });
    assert.deepEqual(result, {
      created: [],
      errors: ["could not run git init: denied"],
      exitCode: 1,
    });
    assert.equal(store.createEntriesFolderCalls, 0);
    assert.equal(store.copyStarterTagsCalls, 0);
  });

  test("init reports missing starter tags after creating the entries folder", () => {
    const store = new MemoryStore();
    store.entriesFolderExists = false;
    store.tagsFileExists = false;
    store.starterTagsAvailable = false;

    const result = initializeLibrary({ store, git: new FakeGit(false) });
    assert.deepEqual(result, {
      created: ["data/.git", "data/entries/"],
      errors: ["templates/tags.toml is missing; cannot create starter tags"],
      exitCode: 1,
    });
  });
});
