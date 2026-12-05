import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs, { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, mock, test } from "node:test";
import { FileStore } from "../src/adapters/file-store.ts";
import { isMissingFile } from "../src/adapters/files.ts";
import { GitCli } from "../src/adapters/git-cli.ts";
import { ShelfRegistryJson } from "../src/adapters/shelf-registry.ts";
import { SyncStateFile } from "../src/adapters/sync-state.ts";
import type { Entry } from "../src/domain/entry.ts";

let temporary: string;

beforeEach(() => {
  temporary = mkdtempSync(join(tmpdir(), "library-missing-"));
});

afterEach(() => {
  mock.restoreAll();
  syncBuiltinESMExports();
  rmSync(temporary, { recursive: true, force: true });
});

function failure(code: string): Error {
  return Object.assign(new Error(`${code}: forced`), { code });
}

/** Makes one `node:fs` function fail with `code`, also for the adapters' named imports. */
function failFs(name: "realpathSync" | "statSync", code: string): void {
  mock.method(fs, name, () => {
    throw failure(code);
  });
  syncBuiltinESMExports();
}

function shelfStore(): { store: FileStore; entry: Entry } {
  const shelf = join(temporary, "work");
  mkdirSync(join(shelf, "entries"), { recursive: true });
  writeFileSync(join(shelf, "entries/target.md"), "target\n");
  const store = new FileStore(temporary, "work", shelf, new Map([["work", shelf]]), () => true);
  return { store, entry: { shelf: "work", id: "source" } as Entry };
}

function gitRepository(): string {
  const shelf = join(temporary, "work");
  execFileSync("git", ["init", "--quiet", shelf]);
  return shelf;
}

describe("isMissingFile", () => {
  test("is true only for ENOENT", () => {
    assert.equal(isMissingFile(failure("ENOENT")), true);
    assert.equal(isMissingFile(failure("EISDIR")), false);
    assert.equal(isMissingFile(failure("EACCES")), false);
    assert.equal(isMissingFile(new Error("no code")), false);
    assert.equal(isMissingFile(undefined), false);
  });
});

describe("narrowed file-system catches rethrow anything but a missing file", () => {
  test("FileStore.linkTarget rethrows a failed realpath", () => {
    const { store, entry } = shelfStore();
    failFs("realpathSync", "EISDIR");
    assert.throws(() => store.linkTarget(entry, "target.md"), { code: "EISDIR" });
  });

  test("FileStore.linkTarget keeps the plain path when realpath finds nothing", () => {
    const { store, entry } = shelfStore();
    failFs("realpathSync", "ENOENT");
    assert.deepEqual(store.linkTarget(entry, "target.md"), { insideEntries: true, exists: true });
  });

  test("FileStore.linkTarget rethrows a failed stat of the target", () => {
    const { store, entry } = shelfStore();
    failFs("statSync", "EISDIR");
    assert.throws(() => store.linkTarget(entry, "target.md"), { code: "EISDIR" });
  });

  test("FileStore.linkTarget reports a target that disappears as missing", () => {
    const { store, entry } = shelfStore();
    failFs("statSync", "ENOENT");
    assert.deepEqual(store.linkTarget(entry, "target.md"), { insideEntries: true, exists: false });
  });

  test("GitCli.isRepository rethrows a failed realpath", () => {
    const git = new GitCli("work", gitRepository());
    failFs("realpathSync", "EISDIR");
    assert.throws(() => git.isRepository(), { code: "EISDIR" });
  });

  test("GitCli.isRepository is false when the shelf path disappears", () => {
    const git = new GitCli("work", gitRepository());
    failFs("realpathSync", "ENOENT");
    assert.equal(git.isRepository(), false);
  });

  test("GitCli rethrows a failed realpath while it cleans a failed clone's error", () => {
    const git = new GitCli("work", join(temporary, "work"));
    failFs("realpathSync", "EISDIR");
    assert.throws(() => git.clone(join(temporary, "no-such-remote.git")), { code: "EISDIR" });
  });

  test("GitCli keeps the plain path in a failed clone's error when the shelf path is missing", () => {
    const git = new GitCli("work", join(temporary, "work"));
    failFs("realpathSync", "ENOENT");
    assert.match(git.clone(join(temporary, "no-such-remote.git")).error ?? "", /could not clone shelf work/);
  });

  test("SyncStateFile rethrows a sync-state path that is a folder", () => {
    const state = new SyncStateFile(temporary);
    mkdirSync(state.path);
    assert.throws(() => state.lastAttempt("work"), { code: "EISDIR" });
  });

  test("ShelfRegistryJson.read rethrows a registry path that is a folder", () => {
    const config = join(temporary, "config");
    mkdirSync(join(config, "shelves.json"), { recursive: true });
    assert.throws(() => new ShelfRegistryJson(temporary, config).read(), { code: "EISDIR" });
  });

  test("ShelfRegistryJson migration rethrows an old registry path that is a folder", () => {
    mkdirSync(join(temporary, "local", "shelves.toml"), { recursive: true });
    const registry = new ShelfRegistryJson(temporary, join(temporary, "config"));
    assert.throws(() => registry.migrateFromLegacy(), { code: "EISDIR" });
  });
});
