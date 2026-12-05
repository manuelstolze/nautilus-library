import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { ShelfRegistryJson } from "../src/adapters/shelf-registry.ts";
import type { ShelfRegistryPort } from "../src/commands/ports.ts";
import { FakeShelfRegistry } from "./fakes/fake-environment.ts";

// The ShelfRegistryPort contract: FakeShelfRegistry must behave like ShelfRegistryJson in
// a real config folder (testing-boundaries skill, rule 2).

/** A registry with no shelves, the Library root, the folder relative paths resolve against, and a free shelf path. */
type RegistrySubject = {
  registry: ShelfRegistryPort;
  root: string;
  cwd: string;
  shelfPath(name: string): string;
};

export function shelfRegistryContract(name: string, open: (options?: { legacy?: boolean }) => RegistrySubject): void {
  describe(`ShelfRegistryPort contract: ${name}`, () => {
    test("starts with no shelves and names where it is kept", () => {
      const { registry } = open();
      assert.deepEqual(registry.read(), { shelves: new Map() });
      assert.notEqual(registry.location, "");
    });

    test("registers a shelf, replaces it, and sets its remote", () => {
      const { registry, shelfPath } = open();
      assert.deepEqual(registry.register("work", shelfPath("work"), null), {});
      assert.deepEqual(registry.read().shelves.get("work"), { path: shelfPath("work"), remote: null });
      assert.deepEqual(registry.register("work", shelfPath("other"), "/remotes/a.git"), {});
      assert.deepEqual(registry.read().shelves.get("work"), { path: shelfPath("other"), remote: "/remotes/a.git" });
      assert.deepEqual(registry.setRemote("work", "/remotes/b.git"), {});
      assert.deepEqual(registry.read().shelves.get("work"), { path: shelfPath("other"), remote: "/remotes/b.git" });
    });

    test("ignores a remote for a shelf it does not know", () => {
      const { registry } = open();
      assert.deepEqual(registry.setRemote("work", "/remotes/a.git"), {});
      assert.deepEqual(registry.read(), { shelves: new Map() });
    });

    test("returns a copy that callers cannot change it through", () => {
      const { registry, shelfPath } = open();
      registry.register("work", shelfPath("work"), null);
      registry.read().shelves.delete("work");
      assert.equal(registry.read().shelves.size, 1);
    });

    test("migrates an old registry once", () => {
      assert.equal(open().registry.migrateFromLegacy(), false);
      const { registry } = open({ legacy: true });
      assert.equal(registry.migrateFromLegacy(), true);
      assert.equal(registry.migrateFromLegacy(), false);
    });

    test("resolves relative paths against the working folder and spots paths inside the Library", () => {
      const { registry, root, cwd } = open();
      assert.deepEqual(registry.resolvePath("shelf"), { path: join(cwd, "shelf"), insideLibrary: false });
      assert.deepEqual(registry.resolvePath(join(root, "shelf")), { path: join(root, "shelf"), insideLibrary: true });
      assert.equal(registry.insideRoot(root), true);
      assert.equal(registry.insideRoot(join(cwd, "shelf")), false);
    });
  });
}

shelfRegistryContract("FakeShelfRegistry", (options = {}) => {
  const registry = new FakeShelfRegistry();
  registry.legacy = options.legacy ?? false;
  return { registry, root: "/library", cwd: "/cwd", shelfPath: (name) => `/shelves/${name}` };
});

const temporaries: string[] = [];
after(() => {
  for (const folder of temporaries) rmSync(folder, { recursive: true, force: true });
});

shelfRegistryContract("ShelfRegistryJson", (options = {}) => {
  const temporary = realpathSync(mkdtempSync(join(tmpdir(), "library-registry-contract-")));
  temporaries.push(temporary);
  const root = join(temporary, "library");
  const cwd = join(temporary, "cwd");
  mkdirSync(root);
  mkdirSync(cwd);
  if (options.legacy) {
    mkdirSync(join(root, "local"));
    writeFileSync(
      join(root, "local", "shelves.toml"),
      `[shelves]\nwork = ${JSON.stringify(join(temporary, "work"))}\n`,
    );
  }
  return {
    registry: new ShelfRegistryJson(root, join(temporary, "config"), cwd),
    root,
    cwd,
    shelfPath: (name) => join(temporary, "shelves", name),
  };
});
