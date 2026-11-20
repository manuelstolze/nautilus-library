import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, test } from "node:test";

const SCRIPT = resolve(import.meta.dirname, "..", "scripts", "tag-version.mjs");
// Keep the developer's global and system Git settings, such as hooks or
// signing, out of the temporary repositories.
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

let temporary: string;
let remote: string;
let clone: string;

beforeEach(() => {
  temporary = mkdtempSync(join(tmpdir(), "library-tag-version-"));
  remote = join(temporary, "remote.git");
  clone = join(temporary, "clone");
  execFileSync("git", ["init", "--quiet", "--bare", remote], { env: ENV });
  execFileSync("git", ["clone", "--quiet", remote, clone], { env: ENV, stdio: "ignore" });
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.invalid");
  commit("1.2.3");
});

afterEach(() => rmSync(temporary, { recursive: true, force: true }));

function git(...args: string[]): string {
  return execFileSync("git", ["-C", clone, ...args], { encoding: "utf8", env: ENV });
}

/** Commits a package.json with `version` and pushes it to the remote's `main`. */
function commit(version?: string): string {
  writeFileSync(join(clone, "package.json"), `${JSON.stringify({ name: "fixture", version })}\n`);
  git("add", "package.json");
  git("commit", "--quiet", "--allow-empty", "-m", `set version ${version}`);
  git("push", "--quiet", "origin", "HEAD:main");
  return git("rev-parse", "HEAD").trim();
}

function remoteTags(): string {
  return execFileSync("git", ["-C", remote, "show-ref", "--tags"], { encoding: "utf8", env: ENV }).trim();
}

function tagVersion(): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [SCRIPT], { cwd: clone, encoding: "utf8", env: ENV });
  return { status: result.status, output: result.stdout + result.stderr };
}

test("creates v<version> on HEAD and pushes it when the remote has no such tag", () => {
  const head = git("rev-parse", "HEAD").trim();
  const { status, output } = tagVersion();
  assert.equal(status, 0, output);
  assert.equal(remoteTags(), `${head} refs/tags/v1.2.3`);
  assert.equal(git("tag", "--list").trim(), "");
});

test("leaves the tags unchanged and exits 0 when v<version> is already on HEAD", () => {
  git("tag", "v1.2.3");
  git("push", "--quiet", "origin", "v1.2.3");
  const before = remoteTags();
  const { status, output } = tagVersion();
  assert.equal(status, 0, output);
  assert.equal(remoteTags(), before);
});

test("leaves the tags unchanged and exits 0 when v<version> is on another commit", () => {
  git("tag", "v1.2.3");
  git("push", "--quiet", "origin", "v1.2.3");
  git("tag", "--delete", "v1.2.3");
  const head = commit("1.2.3");
  const before = remoteTags();
  const { status, output } = tagVersion();
  assert.equal(status, 0, output);
  assert.equal(remoteTags(), before);
  assert.equal(before.includes(head), false);
  assert.equal(git("tag", "--list").trim(), "");
});

test("exits non-zero when a Git command fails", () => {
  git("remote", "remove", "origin");
  const { status } = tagVersion();
  assert.notEqual(status, 0);
});

test("exits non-zero and pushes no tag when package.json has no version", () => {
  commit();
  const { status } = tagVersion();
  assert.notEqual(status, 0);
  assert.throws(() => remoteTags());
});
