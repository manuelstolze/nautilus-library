import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { GitCli } from "../src/adapters/git-cli.ts";

const IDENTITY = {
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
};
Object.assign(process.env, IDENTITY);

let temporary: string;

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

/** A bare remote with one commit on main, and a working clone of it that other tests push from. */
function remoteWithCommit(): { bare: string; other: string } {
  const bare = join(temporary, "remote.git");
  execFileSync("git", ["init", "--quiet", "--bare", "--initial-branch=main", bare]);
  const other = join(temporary, "other");
  execFileSync("git", ["clone", "--quiet", bare, other]);
  git(other, "checkout", "--quiet", "-B", "main");
  writeFileSync(join(other, "tags.toml"), "");
  git(other, "add", "tags.toml");
  git(other, "commit", "--quiet", "-m", "first");
  git(other, "push", "--quiet", "origin", "main");
  return { bare, other };
}

function commitFile(cwd: string, file: string, text: string): void {
  writeFileSync(join(cwd, file), text);
  git(cwd, "add", file);
  git(cwd, "commit", "--quiet", "-m", file);
}

beforeEach(() => {
  temporary = realpathSync(mkdtempSync(join(tmpdir(), "git-cli-")));
});

afterEach(() => {
  rmSync(temporary, { recursive: true, force: true });
});

test("clone fills an empty path, and setRemote adds or replaces origin", () => {
  const { bare } = remoteWithCommit();
  const shelf = join(temporary, "shelf");
  mkdirSync(shelf);
  const repository = new GitCli("work", shelf);
  assert.deepEqual(repository.clone(bare), {});
  assert.equal(git(shelf, "log", "--format=%s"), "first");
  assert.equal(git(shelf, "remote", "get-url", "origin"), bare);

  assert.deepEqual(repository.setRemote("/srv/other.git"), {});
  assert.equal(git(shelf, "remote", "get-url", "origin"), "/srv/other.git");

  const fresh = join(temporary, "fresh");
  execFileSync("git", ["init", "--quiet", fresh]);
  assert.deepEqual(new GitCli("fresh", fresh).setRemote(bare), {});
  assert.equal(git(fresh, "remote", "get-url", "origin"), bare);
});

test("clone refuses a path that is not empty", () => {
  const { bare } = remoteWithCommit();
  const shelf = join(temporary, "full");
  mkdirSync(shelf);
  writeFileSync(join(shelf, "note"), "x");
  assert.match(new GitCli("full", shelf).clone(bare).error!, /not empty/);
});

test("fetchFastForward pulls a new remote commit", () => {
  const { bare, other } = remoteWithCommit();
  const shelf = join(temporary, "shelf");
  const repository = new GitCli("work", shelf);
  repository.clone(bare);
  commitFile(other, "second", "2");
  git(other, "push", "--quiet", "origin", "main");
  assert.deepEqual(repository.fetchFastForward(), {});
  assert.equal(git(shelf, "log", "-1", "--format=%s"), "second");
});

test("a diverged shelf returns a failure and is neither merged nor pushed with force", () => {
  const { bare, other } = remoteWithCommit();
  const shelf = join(temporary, "shelf");
  const repository = new GitCli("work", shelf);
  repository.clone(bare);
  commitFile(other, "remote-change", "r");
  git(other, "push", "--quiet", "origin", "main");
  commitFile(shelf, "local-change", "l");
  const local = git(shelf, "rev-parse", "HEAD");

  assert.match(repository.fetchFastForward().error!, /work.*nothing was merged/);
  assert.equal(git(shelf, "rev-parse", "HEAD"), local);
  assert.match(repository.push().error!, /could not push shelf work/);
  assert.equal(git(bare, "log", "-1", "--format=%s", "main"), "remote-change");
});

test("push sends local commits to origin and sets the upstream", () => {
  const bare = join(temporary, "empty.git");
  execFileSync("git", ["init", "--quiet", "--bare", bare]);
  const shelf = join(temporary, "shelf");
  execFileSync("git", ["init", "--quiet", "--initial-branch=main", shelf]);
  const repository = new GitCli("work", shelf);
  repository.setRemote(bare);
  assert.deepEqual(repository.push(), {}, "an unborn branch has nothing to push");
  commitFile(shelf, "tags.toml", "");
  assert.deepEqual(repository.push(), {});
  assert.equal(git(bare, "log", "-1", "--format=%s", "main"), "tags.toml");
  assert.equal(git(shelf, "rev-parse", "--abbrev-ref", "main@{upstream}"), "origin/main");
});

test("an unreachable remote returns a failure without a shelf path", () => {
  const shelf = join(temporary, "shelf");
  execFileSync("git", ["init", "--quiet", shelf]);
  commitFile(shelf, "tags.toml", "");
  const repository = new GitCli("work", shelf);
  repository.setRemote(join(temporary, "missing.git"));
  const fetched = repository.fetchFastForward().error!;
  assert.match(fetched, /could not reach the remote of shelf work/);
  assert.equal(fetched.includes(shelf), false);
  assert.match(repository.push().error!, /could not push shelf work/);
});
