import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, test } from "node:test";
import { ShelfRegistryFile } from "../src/adapters/shelf-registry.ts";
import { libraryEnvironment, main } from "../scripts/library.ts";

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

test("resolves an absolute path outside the root and ignores the registry directory", () => {
  temporary = mkdtempSync(join(tmpdir(), "shelves-registry-"));
  const root = join(temporary, "library");
  const registry = new ShelfRegistryFile(root);
  assert.deepEqual(registry.resolvePath(join(temporary, "private")), {
    path: join(realpathSync(temporary), "private"),
    insideLibrary: false,
  });
  assert.equal(execFileSync("git", ["check-ignore", "local/shelves.toml"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  }).trim(), "local/shelves.toml");
});

test("resolves a relative path against the current directory, not the Library root", () => {
  temporary = mkdtempSync(join(tmpdir(), "shelves-registry-"));
  const root = join(temporary, "library");
  const cwd = join(temporary, "elsewhere");
  const registry = new ShelfRegistryFile(root, cwd);
  assert.equal(registry.resolvePath("../data/work").path, join(realpathSync(temporary), "data/work"));
  assert.equal(registry.resolvePath("work").path, join(realpathSync(temporary), "elsewhere/work"));
});

test("init refuses the Library root and every path inside it, and creates nothing", () => {
  temporary = mkdtempSync(join(tmpdir(), "shelves-registry-"));
  const root = join(temporary, "library");
  const elsewhere = join(temporary, "elsewhere");
  mkdirSync(join(root, "local"), { recursive: true });
  mkdirSync(elsewhere);
  symlinkSync(root, join(temporary, "link"));
  const cases: Array<[string, string]> = [
    [root, elsewhere],
    [join(root, "local/work"), elsewhere],
    [join(root, "x/work"), elsewhere],
    ["../library/x/work", elsewhere],
    ["..", join(root, "local")],
    [join(temporary, "link/work"), elsewhere],
  ];
  for (const [path, cwd] of cases) {
    const before = readdirSync(root, { recursive: true });
    const lines: string[] = [];
    const originalLog = console.log;
    console.log = (...values: unknown[]) => lines.push(values.map(String).join(" "));
    let exitCode: number;
    try {
      exitCode = main(["init", "work", path, "--json"], root, new Date(), { readStdin: () => "" }, libraryEnvironment(root, cwd));
    } finally {
      console.log = originalLog;
    }
    assert.equal(exitCode, 3, path);
    const { error } = JSON.parse(lines.join("\n"));
    assert.equal(error.code, "refused", path);
    assert.equal(error.message, "a shelf must not lie inside the Library root", path);
    assert.deepEqual(readdirSync(root, { recursive: true }), before, path);
    assert.equal(existsSync(join(root, "local/shelves.toml")), false, path);
  }
  assert.equal(new ShelfRegistryFile(root, elsewhere).resolvePath("../outside/work").insideLibrary, false);
});
