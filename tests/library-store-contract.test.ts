import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { after, describe, test } from "node:test";
import { FileStore } from "../src/adapters/file-store.ts";
import type { LibraryStore } from "../src/commands/ports.ts";
import type { Entry } from "../src/domain/entry.ts";
import { MemoryStore } from "./fakes/memory-store.ts";

// The LibraryStore contract: MemoryStore must behave like FileStore on a real folder
// (testing-boundaries skill, rule 2).

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENTRY = "---\ntype: concept\nstatus: draft\n---\n\n# A\n";

/** Opens a store for shelf `work`: an existing shelf without entries or tags, or a missing one. */
type StoreFactory = (options?: { missing?: boolean }) => LibraryStore;

function entryOf(store: LibraryStore, id: string): Entry {
  const entry = store.load().entries.find((item) => item.id === id);
  assert.ok(entry, `entry ${id} is not loaded`);
  return entry;
}

export function libraryStoreContract(name: string, open: StoreFactory): void {
  describe(`LibraryStore contract: ${name}`, () => {
    test("a missing shelf loads as missing with no entries", () => {
      const snapshot = open({ missing: true }).load();
      assert.equal(snapshot.status, "missing");
      assert.deepEqual(snapshot.entries, []);
    });

    test("an empty shelf has no entries or tags and reports its missing tags", () => {
      const store = open();
      const snapshot = store.load();
      assert.equal(snapshot.name, "work");
      assert.equal(snapshot.status, "ok");
      assert.deepEqual(snapshot.entries, []);
      assert.deepEqual([...snapshot.tags], []);
      assert.equal(snapshot.loadErrors.length, 1);
      assert.deepEqual(store.readTags(), { text: "" });
    });

    test("removes only the empty entries folder and starter tags", () => {
      const store = open();
      store.createEntriesFolder();
      store.copyStarterTags();
      assert.deepEqual(store.removeStarterTags(), {});
      assert.deepEqual(store.readTags(), { text: "" });
      assert.deepEqual(store.removeEntriesFolder(), {});
      assert.deepEqual(store.createEntriesFolder(), { created: true });
      assert.deepEqual(store.copyStarterTags(), { created: true });
    });

    test("reports when the entries folder is not empty and keeps its files", () => {
      const store = open();
      store.writeEntry("alpha", ENTRY);
      assert.match(store.removeEntriesFolder().error ?? "", /could not remove entries/);
      assert.equal(entryOf(store, "alpha").raw, ENTRY);
    });

    test("creates the entries folder and starter tags once", () => {
      const store = open();
      assert.deepEqual(store.createEntriesFolder(), { created: true });
      assert.deepEqual(store.createEntriesFolder(), { created: false });
      assert.deepEqual(store.copyStarterTags(), { created: true });
      assert.deepEqual(store.copyStarterTags(), { created: false });
      const tags = store.readTags();
      assert.equal(tags.error, undefined);
      assert.notEqual(tags.text, "");
      const snapshot = store.load();
      assert.ok(snapshot.tags.has("setup"));
      assert.deepEqual(snapshot.loadErrors, []);
    });

    test("writes a new entry without an entries folder, refuses to create it twice, and replaces it", () => {
      const store = open();
      assert.deepEqual(store.writeEntry("alpha", ENTRY, { create: true }), {});
      assert.match(store.writeEntry("alpha", ENTRY, { create: true }).error ?? "", /already exists/);
      const changed = `${ENTRY}\nChanged.\n`;
      assert.deepEqual(store.writeEntry("alpha", changed), {});
      const entries = store.load().entries;
      assert.deepEqual(
        entries.map((entry) => [entry.shelf, entry.id, entry.raw]),
        [["work", "alpha", changed]],
      );
    });

    test("loads entries sorted by ID and reports their parse errors", () => {
      const store = open();
      store.writeEntry("beta", ENTRY);
      store.writeEntry("alpha", "no frontmatter\n");
      const snapshot = store.load();
      assert.deepEqual(
        snapshot.entries.map((entry) => entry.id),
        ["alpha", "beta"],
      );
      assert.equal(entryOf(store, "beta").frontmatter.type, "concept");
      assert.ok(
        snapshot.loadErrors.some((error) => error.includes("alpha")),
        JSON.stringify(snapshot.loadErrors),
      );
    });

    test("writes tags and reports invalid TOML on read and load", () => {
      const store = open();
      assert.deepEqual(store.writeTags('auth = "Access."\n'), {});
      assert.deepEqual(store.readTags(), { text: 'auth = "Access."\n' });
      assert.deepEqual([...store.load().tags], ["auth"]);
      assert.deepEqual(store.writeTags("auth = [\n"), {});
      const tags = store.readTags();
      assert.equal(tags.text, "auth = [\n");
      assert.match(tags.error ?? "", /invalid TOML/);
      assert.ok(store.load().loadErrors.some((error) => error.includes("invalid TOML")));
    });

    test("tells whether a link target is an existing entry on the shelf", () => {
      const store = open();
      store.writeEntry("alpha", ENTRY);
      const alpha = entryOf(store, "alpha");
      assert.deepEqual(store.linkTarget(alpha, "beta.md"), { insideEntries: true, exists: false });
      store.writeEntry("beta", ENTRY);
      assert.deepEqual(store.linkTarget(alpha, "beta.md"), { insideEntries: true, exists: true });
      assert.deepEqual(store.linkTarget(alpha, "beta.md#section"), { insideEntries: true, exists: true });
      assert.deepEqual(store.linkTarget(alpha, "../tags.toml"), { insideEntries: false, exists: false });
    });
  });
}

libraryStoreContract("MemoryStore", (options = {}) => {
  const store = new MemoryStore("work");
  store.tags.clear();
  store.entriesFolderExists = false;
  store.tagsFileExists = false;
  if (options.missing) store.status = "missing";
  return store;
});

const temporaries: string[] = [];
after(() => {
  for (const folder of temporaries) rmSync(folder, { recursive: true, force: true });
});

libraryStoreContract("FileStore", (options = {}) => {
  const temporary = realpathSync(mkdtempSync(join(tmpdir(), "library-store-contract-")));
  temporaries.push(temporary);
  const shelf = join(temporary, "work");
  if (!options.missing) mkdirSync(shelf);
  return new FileStore(REPO_ROOT, "work", shelf, new Map([["work", shelf]]), () => true);
});
