import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, test } from "node:test";
import { ShelfRegistryFile } from "../src/adapters/shelf-registry.ts";

const REPO_ROOT = resolve(import.meta.dirname, "..");
let temporary: string;

afterEach(() => {
  if (temporary) rmSync(temporary, { recursive: true, force: true });
});

test("writes and reads a default shelf and two registered shelves", () => {
  temporary = mkdtempSync(join(tmpdir(), "shelves-registry-"));
  const registry = new ShelfRegistryFile(temporary);
  const work = registry.resolvePath("/tmp/work-shelf");
  const privateShelf = registry.resolvePath("/tmp/private-shelf");

  assert.deepEqual(registry.register("work", work.path, false), {});
  assert.deepEqual(registry.register("private", privateShelf.path, true), {});
  assert.deepEqual(registry.read(), {
    default: "private",
    shelves: new Map([
      ["work", work.path],
      ["private", privateShelf.path],
    ]),
  });
});

test("resolves the default path under local and ignores the registry directory", () => {
  temporary = mkdtempSync(join(tmpdir(), "shelves-registry-"));
  const registry = new ShelfRegistryFile(temporary);
  assert.deepEqual(registry.resolvePath(undefined, "private"), {
    path: join(realpathSync(temporary), "local/shelves/private"),
    insideLibrary: true,
    insideLocal: true,
  });
  assert.equal(execFileSync("git", ["check-ignore", "local/shelves.toml"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  }).trim(), "local/shelves.toml");
});
