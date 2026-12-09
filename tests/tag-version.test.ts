import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, test } from "node:test";

const SCRIPT = resolve(import.meta.dirname, "..", "scripts", "tag-version.mjs");
// Keep the developer's global and system Git settings, such as hooks or
// signing, out of the temporary repositories.
const ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_DIR: undefined,
  GIT_WORK_TREE: undefined,
  GITHUB_OUTPUT: undefined,
};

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

function tagVersion(outputPath?: string): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [SCRIPT], {
    cwd: clone,
    encoding: "utf8",
    env: { ...ENV, GITHUB_OUTPUT: outputPath },
    timeout: 10_000,
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

test("creates v<version> on HEAD and writes created=true when it pushes the tag", () => {
  const head = git("rev-parse", "HEAD").trim();
  const outputFile = join(temporary, "github-output");
  const { status, output } = tagVersion(outputFile);
  assert.equal(status, 0, output);
  assert.equal(remoteTags(), `${head} refs/tags/v1.2.3`);
  assert.equal(readFileSync(outputFile, "utf8"), "created=true\ntag=v1.2.3\n");
  assert.equal(git("tag", "--list").trim(), "");
});

test("writes created=false and leaves the tag unchanged when v<version> already exists", () => {
  git("tag", "v1.2.3");
  git("push", "--quiet", "origin", "v1.2.3");
  const before = remoteTags();
  const outputFile = join(temporary, "github-output");
  const { status, output } = tagVersion(outputFile);
  assert.equal(status, 0, output);
  assert.equal(remoteTags(), before);
  assert.equal(readFileSync(outputFile, "utf8"), "created=false\ntag=v1.2.3\n");
});

test("writes created=false when another run pushes v<version> during this run", () => {
  const head = git("rev-parse", "HEAD").trim();
  const hook = join(clone, ".git", "hooks", "pre-push");
  writeFileSync(
    hook,
    `#!/bin/sh
read local_ref local_sha remote_ref remote_sha
git --git-dir="${remote}" update-ref refs/tags/v1.2.3 "$local_sha"
exit 1
`,
  );
  chmodSync(hook, 0o755);
  const outputFile = join(temporary, "github-output");
  const { status, output } = tagVersion(outputFile);
  assert.equal(status, 0, output);
  assert.equal(remoteTags(), `${head} refs/tags/v1.2.3`);
  assert.equal(readFileSync(outputFile, "utf8"), "created=false\ntag=v1.2.3\n");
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

test("does not create GITHUB_OUTPUT when the variable is unset", () => {
  const outputFile = join(temporary, "github-output");
  const { status, output } = tagVersion();
  assert.equal(status, 0, output);
  assert.equal(existsSync(outputFile), false);
});

test("exits non-zero and pushes no tag when package.json has no version", () => {
  commit();
  const { status } = tagVersion();
  assert.notEqual(status, 0);
  assert.throws(() => remoteTags());
});
