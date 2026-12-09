import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, test } from "node:test";
import { GitCli } from "../src/adapters/git-cli.ts";
import type { GitRepository } from "../src/commands/ports.ts";
import { FakeGit } from "./fakes/fake-git.ts";

// The GitRepository contract: FakeGit must behave like GitCli on a real repository with a
// local bare remote (testing-boundaries skill, rule 2).

Object.assign(process.env, {
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
});

/** A repository at a path that does not exist yet, with hooks for what lies outside the port. */
type GitSubject = {
  git: GitRepository;
  /** Changes a file in the work tree, relative to the shelf. */
  touch(file: string): void;
  hasFile(file: string): boolean;
  /** The URL of a reachable remote. */
  remote(): string;
  /** Puts a file in the shelf path, so a clone refuses it. */
  fillPath(): void;
};

export function gitRepositoryContract(name: string, open: () => GitSubject): void {
  describe(`GitRepository contract: ${name}`, () => {
    test("is no repository until init, and init creates it once", () => {
      const { git } = open();
      assert.equal(git.isRepository(), false);
      assert.deepEqual(git.init(), { created: true });
      assert.equal(git.isRepository(), true);
      assert.deepEqual(git.init(), { created: false });
    });

    test("removes only the repository metadata", () => {
      const { git, touch, hasFile } = open();
      git.init();
      touch("notes.md");
      assert.deepEqual(git.removeRepository(), {});
      assert.equal(git.isRepository(), false);
      assert.equal(hasFile("notes.md"), true);
    });

    test("commits only the given file and clears its changes", () => {
      const { git, touch } = open();
      git.init();
      touch("entries/alpha.md");
      touch("entries/beta.md");
      assert.equal(git.hasUncommittedChanges("entries/alpha.md"), true);
      assert.deepEqual(git.commit("entries/alpha.md", "add alpha"), {});
      assert.equal(git.hasUncommittedChanges("entries/alpha.md"), false);
      assert.equal(git.hasUncommittedChanges("entries/beta.md"), true);
    });

    test("cannot fetch or push a commit without a remote", () => {
      const { git, touch } = open();
      git.init();
      touch("tags.toml");
      git.commit("tags.toml", "add tags");
      assert.ok(git.fetchFastForward().error);
      assert.ok(git.push().error);
    });

    test("pushes to and fetches from the remote that setRemote sets", () => {
      const { git, touch, remote } = open();
      git.init();
      const url = remote();
      assert.deepEqual(git.setRemote(url), {});
      assert.deepEqual(git.setRemote(url), {});
      touch("tags.toml");
      git.commit("tags.toml", "add tags");
      assert.deepEqual(git.push(), {});
      assert.deepEqual(git.fetchFastForward(), {});
    });

    test("clones into an empty path and refuses a path that holds files", () => {
      const empty = open();
      assert.deepEqual(empty.git.clone(empty.remote()), {});
      assert.equal(empty.git.isRepository(), true);
      const filled = open();
      filled.fillPath();
      const refused = filled.git.clone(filled.remote());
      assert.equal(refused.notEmpty, true);
      assert.ok(refused.error);
    });
  });
}

test("FakeGit reports a failed repository removal and keeps the repository", () => {
  const git = new FakeGit(true);
  git.removeRepositoryError = "cannot remove repository";
  assert.deepEqual(git.removeRepository(), { error: "cannot remove repository" });
  assert.equal(git.isRepository(), true);
});

gitRepositoryContract("FakeGit", () => {
  const git = new FakeGit(false);
  return {
    git,
    touch: (file) => {
      git.dirty.add(file);
      git.worktreeFiles.add(file);
    },
    hasFile: (file) => git.hasFile(file),
    remote: () => "/remotes/work.git",
    fillPath: () => {
      git.notEmpty = true;
    },
  };
});

const temporaries: string[] = [];
after(() => {
  for (const folder of temporaries) rmSync(folder, { recursive: true, force: true });
});

gitRepositoryContract("GitCli", () => {
  const temporary = mkdtempSync(join(tmpdir(), "library-git-contract-"));
  temporaries.push(temporary);
  const shelf = join(temporary, "work");
  return {
    git: new GitCli("work", shelf),
    touch: (file) => {
      const path = join(shelf, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, `${file}\n`);
    },
    hasFile: (file) => existsSync(join(shelf, file)),
    remote: () => {
      const bare = join(temporary, "remote.git");
      execFileSync("git", ["init", "--quiet", "--bare", bare]);
      return bare;
    },
    fillPath: () => {
      mkdirSync(shelf, { recursive: true });
      writeFileSync(join(shelf, "notes.md"), "notes\n");
    },
  };
});
