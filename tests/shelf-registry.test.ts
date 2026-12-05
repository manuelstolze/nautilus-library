import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { ShelfRegistryJson } from "../src/adapters/shelf-registry.ts";
import { SyncStateFile } from "../src/adapters/sync-state.ts";
import { LibraryError } from "../src/domain/errors.ts";

const REPO_ROOT = resolve(import.meta.dirname, "..");
let temporary: string;
let root: string;
let config: string;

beforeEach(() => {
  temporary = realpathSync(mkdtempSync(join(tmpdir(), "shelves-registry-")));
  root = join(temporary, "library");
  config = join(temporary, "config", "nautilus-library");
  mkdirSync(root);
});

afterEach(() => {
  rmSync(temporary, { recursive: true, force: true });
});

test("a missing registry file has no shelves", () => {
  assert.deepEqual(new ShelfRegistryJson(root, config).read(), { shelves: new Map() });
});

test("writes shelves.json in the config folder with absolute paths and remotes, and nothing under local/", () => {
  const registry = new ShelfRegistryJson(root, config, temporary);
  const work = registry.resolvePath("work-shelf");
  assert.deepEqual(registry.register("work", work.path, "/srv/work.git"), {});
  assert.deepEqual(registry.register("private", join(temporary, "private"), null), {});
  assert.deepEqual(JSON.parse(readFileSync(join(config, "shelves.json"), "utf8")), {
    version: 1,
    shelves: {
      work: { path: join(temporary, "work-shelf"), remote: "/srv/work.git" },
      private: { path: join(temporary, "private"), remote: null },
    },
  });
  assert.deepEqual(registry.read().shelves.get("work"), {
    path: join(temporary, "work-shelf"),
    remote: "/srv/work.git",
  });
  assert.equal(existsSync(join(root, "local")), false);
});

test("records and replaces a remote", () => {
  const registry = new ShelfRegistryJson(root, config);
  registry.register("private", join(temporary, "private"), null);
  assert.deepEqual(registry.setRemote("private", "/srv/a.git"), {});
  assert.deepEqual(registry.setRemote("private", "/srv/b.git"), {});
  assert.equal(registry.read().shelves.get("private")?.remote, "/srv/b.git");
});

test("an invalid registry fails with external", () => {
  mkdirSync(config, { recursive: true });
  const registry = new ShelfRegistryJson(root, config);
  for (const text of [
    "{",
    "[]",
    '{"version":2,"shelves":{}}',
    '{"version":1,"shelves":{"Work":{"path":"/x","remote":null}}}',
    '{"version":1,"shelves":{"work":{"path":"x","remote":null}}}',
    '{"version":1,"shelves":{"work":{"path":"/x","remote":3}}}',
  ]) {
    writeFileSync(join(config, "shelves.json"), text);
    assert.throws(
      () => registry.read(),
      (error: unknown) => error instanceof LibraryError && error.category === "external",
      text,
    );
  }
});

test("migrates local/shelves.toml once, without remotes or the default, and never reads it again", () => {
  mkdirSync(join(root, "local"));
  const legacy = join(root, "local", "shelves.toml");
  writeFileSync(
    legacy,
    `default = "private"\n\n[shelves]\nwork = "${temporary}/work"\nprivate = "${temporary}/private"\n`,
  );
  const registry = new ShelfRegistryJson(root, config);
  assert.equal(registry.migrateFromLegacy(), true);
  const expected = {
    shelves: new Map([
      ["work", { path: join(temporary, "work"), remote: null }],
      ["private", { path: join(temporary, "private"), remote: null }],
    ]),
  };
  assert.deepEqual(registry.read(), expected);
  assert.equal(readFileSync(join(config, "shelves.json"), "utf8").includes("default"), false);
  assert.equal(registry.migrateFromLegacy(), false);
  rmSync(legacy);
  assert.equal(registry.migrateFromLegacy(), false);
  assert.deepEqual(registry.read(), expected);
});

test("does not migrate without an old registry", () => {
  assert.equal(new ShelfRegistryJson(root, config).migrateFromLegacy(), false);
  assert.equal(existsSync(join(config, "shelves.json")), false);
});

test("resolves an absolute path outside the root, and local/ stays ignored", () => {
  const registry = new ShelfRegistryJson(root, config);
  assert.deepEqual(registry.resolvePath(join(temporary, "private")), {
    path: join(temporary, "private"),
    insideLibrary: false,
  });
  assert.equal(registry.resolvePath(join(root, "x")).insideLibrary, true);
  assert.equal(
    execFileSync("git", ["check-ignore", "local/shelves.toml"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    }).trim(),
    "local/shelves.toml",
  );
});

test("resolves a relative path against the current directory, not the Library root", () => {
  const registry = new ShelfRegistryJson(root, config, join(temporary, "elsewhere"));
  assert.equal(registry.resolvePath("../data/work").path, join(temporary, "data/work"));
  assert.equal(registry.resolvePath("work").path, join(temporary, "elsewhere/work"));
  assert.equal(registry.resolvePath("../outside/work").insideLibrary, false);
});

test("the sync state keeps each shelf's last attempt next to the registry", () => {
  const state = new SyncStateFile(config);
  assert.equal(state.lastAttempt("work"), undefined);
  state.record("work", 1000);
  state.record("private", 2000);
  assert.equal(new SyncStateFile(config).lastAttempt("work"), 1000);
  assert.equal(new SyncStateFile(config).lastAttempt("private"), 2000);
  assert.equal(existsSync(join(config, "shelves.json.sync-state.json")), true);
  writeFileSync(state.path, "{");
  assert.equal(state.lastAttempt("work"), undefined);
});
