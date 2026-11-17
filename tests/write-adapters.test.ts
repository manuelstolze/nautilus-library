import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import { FileStore } from "../src/adapters/file-store.ts";
import { GitCli } from "../src/adapters/git-cli.ts";

let temporary: string;
let shelf: string;

function git(...args: string[]): string {
  return execFileSync("git", ["-C", shelf, ...args], { encoding: "utf8" });
}

beforeEach(() => {
  temporary = mkdtempSync(join(tmpdir(), "library-write-"));
  shelf = join(temporary, "work");
  mkdirSync(join(shelf, "entries"), { recursive: true });
  execFileSync("git", ["init", "--quiet", shelf]);
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.invalid");
  git("config", "commit.gpgsign", "false");
  writeFileSync(join(shelf, "tags.toml"), 'setup = "Installing tools."\n');
  writeFileSync(join(shelf, "entries/old.md"), "old\n");
  git("add", ".");
  git("commit", "--quiet", "-m", "start");
});

afterEach(() => rmSync(temporary, { recursive: true, force: true }));

function store(): FileStore {
  return new FileStore(temporary, "work", shelf, new Map([["work", shelf]]), () => true);
}

describe("write adapters", () => {
  test("commit stages and commits only the given file and leaves other changes alone", () => {
    writeFileSync(join(shelf, "entries/old.md"), "changed but not committed\n");
    writeFileSync(join(shelf, "entries/staged.md"), "staged\n");
    git("add", "entries/staged.md");
    writeFileSync(join(shelf, "notes.txt"), "untracked\n");

    assert.deepEqual(store().writeEntry("new-entry", "new\n"), {});
    assert.deepEqual(new GitCli("work", shelf).commit("entries/new-entry.md", "📝 docs(library): draft new-entry"), {});

    assert.equal(git("log", "-1", "--format=%s"), "📝 docs(library): draft new-entry\n");
    assert.equal(git("show", "--name-only", "--format=", "HEAD"), "entries/new-entry.md\n");
    assert.equal(git("status", "--porcelain"), " M entries/old.md\nA  entries/staged.md\n?? notes.txt\n");
  });

  test("commit reports a failure without the shelf path", () => {
    const result = new GitCli("work", shelf).commit("entries/missing.md", "message");
    assert.ok(result.error?.startsWith("could not stage work/entries/missing.md: "), result.error ?? "no error");
    assert.equal(result.error?.includes(shelf), false);
  });

  test("writes are atomic and leave no temporary file behind", () => {
    assert.deepEqual(store().writeTags('setup = "Installing tools."\nbilling = "Billing."\n'), {});
    assert.equal(readFileSync(join(shelf, "tags.toml"), "utf8"), 'setup = "Installing tools."\nbilling = "Billing."\n');
    assert.deepEqual(store().readTags(), { text: 'setup = "Installing tools."\nbilling = "Billing."\n' });

    mkdirSync(join(shelf, "entries/blocked.md"));
    writeFileSync(join(shelf, "entries/blocked.md/keep"), "keep\n");
    const failed = store().writeEntry("blocked", "new\n");
    assert.deepEqual(failed, { error: "could not write work/entries/blocked.md" });
    assert.equal(readFileSync(join(shelf, "entries/blocked.md/keep"), "utf8"), "keep\n");
    assert.deepEqual(readdirSync(join(shelf, "entries")).sort(), ["blocked.md", "old.md"]);
    assert.deepEqual(readdirSync(shelf).filter((name) => name.endsWith(".tmp")), []);
  });
});
