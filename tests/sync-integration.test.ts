import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import { GitCli } from "../src/adapters/git-cli.ts";
import { addEntry } from "../src/commands/add.ts";
import { findEntries } from "../src/commands/find.ts";
import { libraryEnvironment } from "../scripts/library.ts";

Object.assign(process.env, {
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
});

const INTERVAL = 15 * 60 * 1000;
let temporary: string;
let root: string;
let config: string;
let clock: { time: number; now(): number };

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function entry(summary: string): string {
  return [
    "---",
    "type: how-to",
    `summary: ${summary}`,
    "status: draft",
    "tags: setup",
    "---",
    "",
    "# Set up Node",
    "",
    "## Goal",
    "Node runs.",
    "",
    "## Prerequisites",
    "None.",
    "",
    "## Steps",
    "1. Install Node.",
    "",
    "## Check",
    "Run `node --version`.",
    "",
  ].join("\n");
}

/** A bare remote for a shelf and a second working copy of it, as if on another machine. */
function remote(name: string): { bare: string; other: string } {
  const bare = join(temporary, `${name}.git`);
  execFileSync("git", ["init", "--quiet", "--bare", "--initial-branch=main", bare]);
  const other = join(temporary, `other-${name}`);
  execFileSync("git", ["clone", "--quiet", bare, other]);
  git(other, "checkout", "--quiet", "-B", "main");
  writeFileSync(join(other, "tags.toml"), 'setup = "Installing tools."\n');
  mkdirSync(join(other, "entries"));
  writeFileSync(join(other, `entries/${name}-first.md`), entry("The first entry."));
  git(other, "add", ".");
  git(other, "commit", "--quiet", "-m", "first");
  git(other, "push", "--quiet", "origin", "main");
  return { bare, other };
}

/** Commits a new entry in the other working copy and pushes it to the remote. */
function pushFromElsewhere(other: string, id: string): void {
  writeFileSync(join(other, `entries/${id}.md`), entry(`Entry ${id}.`));
  git(other, "add", ".");
  git(other, "commit", "--quiet", "-m", id);
  git(other, "push", "--quiet", "origin", "main");
}

function environment(syncIntervalMs = INTERVAL) {
  return libraryEnvironment(root, { cwd: temporary, configFolder: config, clock, syncIntervalMs });
}

/** Clones a shelf from its remote and registers it. */
function cloneShelf(name: string, bare: string): string {
  const path = join(temporary, "shelves", name);
  assert.deepEqual(new GitCli(name, path).clone(bare), {});
  assert.deepEqual(environment().registry.register(name, path, bare), {});
  return path;
}

function ids(syncIntervalMs = INTERVAL): { ids: string[]; warnings: string[] } {
  const found = findEntries(environment(syncIntervalMs), { all: true });
  assert.equal(found.exitCode, 0);
  return { ids: found.entries.map((item) => `${item.shelf}/${item.id}`), warnings: found.warnings };
}

function add(shelf: string, id: string, syncIntervalMs = INTERVAL) {
  return addEntry(
    environment(syncIntervalMs),
    { readStdin: () => entry(`Entry ${id}.`) },
    {
      type: "how-to",
      id,
      shelf,
      created: "2026-12-05",
    },
  );
}

beforeEach(() => {
  temporary = realpathSync(mkdtempSync(join(tmpdir(), "library-sync-")));
  root = join(temporary, "library");
  config = join(temporary, "config", "nautilus-library");
  mkdirSync(join(root, "templates"), { recursive: true });
  writeFileSync(join(root, "templates/tags.toml"), 'setup = "Installing tools."\n');
  clock = {
    time: 1_000_000_000_000,
    now() {
      return this.time;
    },
  };
});

afterEach(() => rmSync(temporary, { recursive: true, force: true }));

describe("shelf sync", () => {
  test("(a) a due read pulls new remote commits into every shelf; (b) a read within the interval does not", () => {
    const work = remote("work");
    const privateShelf = remote("private");
    cloneShelf("work", work.bare);
    cloneShelf("private", privateShelf.bare);
    assert.deepEqual(ids(), { ids: ["private/private-first", "work/work-first"], warnings: [] });

    pushFromElsewhere(work.other, "work-second");
    pushFromElsewhere(privateShelf.other, "private-second");
    clock.time += INTERVAL - 1;
    assert.equal(ids().ids.includes("work/work-second"), false, "a read within the interval does not pull");

    clock.time += 1;
    assert.deepEqual(ids().ids, [
      "private/private-first",
      "private/private-second",
      "work/work-first",
      "work/work-second",
    ]);
  });

  test("(b) a read within the interval does not contact the remote, even an unreachable one", () => {
    const work = remote("work");
    const path = cloneShelf("work", work.bare);
    ids();
    git(path, "remote", "set-url", "origin", join(temporary, "missing.git"));
    assert.deepEqual(ids().warnings, []);
  });

  test("(c) add --shelf work pushes only work", () => {
    const work = remote("work");
    const privateShelf = remote("private");
    cloneShelf("work", work.bare);
    cloneShelf("private", privateShelf.bare);
    const privateHead = git(privateShelf.bare, "rev-parse", "main");
    const env = environment();
    const result = add("work", "node-setup");
    assert.equal(result.exitCode, 0);
    assert.deepEqual(result.warnings, []);
    assert.equal(git(work.bare, "log", "-1", "--format=%s", "main"), "📝 docs(library): draft node-setup");
    assert.equal(git(privateShelf.bare, "rev-parse", "main"), privateHead);
    assert.equal(env.syncState.lastAttempt("private"), undefined);
    assert.equal(env.syncState.lastAttempt("work"), clock.time);
  });

  test("(d) a diverged shelf warns, keeps its local commit, and is neither merged nor pushed with force", () => {
    const work = remote("work");
    const path = cloneShelf("work", work.bare);
    pushFromElsewhere(work.other, "remote-only");
    const remoteHead = git(work.bare, "rev-parse", "main");

    const result = add("work", "local-only");
    assert.equal(result.exitCode, 0);
    assert.match(result.warnings.join("\n"), /^work: sync failed; .*nothing was merged/m);
    const localHead = git(path, "rev-parse", "HEAD");
    assert.equal(git(path, "log", "-1", "--format=%s"), "📝 docs(library): draft local-only");
    assert.equal(git(path, "rev-list", "--parents", "-n", "1", "HEAD").split(" ").length, 2, "no merge commit");
    assert.equal(git(work.bare, "rev-parse", "main"), remoteHead);

    clock.time += INTERVAL;
    assert.match(ids().warnings.join("\n"), /^work: sync failed; .*nothing was merged/m);
    assert.equal(git(path, "rev-parse", "HEAD"), localHead);
    assert.equal(git(work.bare, "rev-parse", "main"), remoteHead);
  });

  test("(e) an unreachable remote warns on a read and on a write, and the write exits 0 with its commit", () => {
    const work = remote("work");
    const path = cloneShelf("work", work.bare);
    const missing = join(temporary, "missing.git");
    git(path, "remote", "set-url", "origin", missing);
    assert.match(ids().warnings.join("\n"), /^work: sync failed; .*could not reach the remote of shelf work/m);

    const result = add("work", "offline");
    assert.equal(result.exitCode, 0);
    assert.equal(result.error, undefined);
    assert.match(result.warnings.join("\n"), /^work: sync failed; /m);
    assert.equal(git(path, "log", "-1", "--format=%s"), "📝 docs(library): draft offline");
  });

  test("(f) interval 0 syncs on every read", () => {
    const work = remote("work");
    cloneShelf("work", work.bare);
    ids(0);
    pushFromElsewhere(work.other, "second");
    assert.equal(ids(0).ids.includes("work/second"), true);
    pushFromElsewhere(work.other, "third");
    assert.equal(ids(0).ids.includes("work/third"), true);
  });
});

describe("shelves without a remote", () => {
  test("work and warn with the shelf name and `library shelf remote` until a remote is set", () => {
    const work = remote("work");
    const path = cloneShelf("work", work.bare);
    git(path, "remote", "remove", "origin");
    environment().registry.register("work", path, null);

    const warning = /^work: .*`library shelf remote work <url>`/m;
    assert.match(ids().warnings.join("\n"), warning);
    const added = add("work", "no-remote");
    assert.equal(added.exitCode, 0);
    assert.match(added.warnings.join("\n"), warning);
  });
});
