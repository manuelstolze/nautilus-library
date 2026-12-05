import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { ShelfRegistryFile } from "../src/adapters/shelf-registry.ts";
import { main } from "../scripts/library.ts";

let temporary: string;
let root: string;
let shelf: string;

beforeEach(() => {
  temporary = mkdtempSync(join(tmpdir(), "library-integration-"));
  root = join(temporary, "library");
  shelf = join(temporary, "shelves/work");
  mkdirSync(join(root, "templates"), { recursive: true });
  writeFileSync(join(root, "templates/tags.toml"), 'setup = "Installing tools."\n');
});

afterEach(() => rmSync(temporary, { recursive: true, force: true }));

function git(...args: string[]): string {
  return execFileSync("git", ["-C", shelf, ...args], { encoding: "utf8" });
}

function run(args: string[], stdin = ""): { exitCode: number; output: string } {
  const lines: string[] = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (...values: unknown[]) => lines.push(values.map(String).join(" "));
  console.error = (...values: unknown[]) => lines.push(values.map(String).join(" "));
  try {
    const exitCode = main(args, root, new Date("2026-11-17T09:00:00.000Z"), { readStdin: () => stdin });
    const output = lines.join("\n");
    assert.equal(output.includes(temporary), false, `output contains a temporary path: ${output}`);
    return { exitCode, output };
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
}

const ENTRY = [
  "---",
  "type: how-to",
  "summary: Install Node on a new machine.",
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
  "1. Instal Node.",
  "",
  "## Check",
  "Run `node --version`.",
  "",
].join("\n");

test("add, edit --small-fix, approve, and archive each commit one file through the CLI", () => {
  assert.equal(run(["init", "work", shelf]).exitCode, 0);
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.invalid");
  git("config", "commit.gpgsign", "false");
  writeFileSync(join(shelf, "unrelated.txt"), "not part of any write\n");

  assert.deepEqual(run(["add", "how-to", "node-setup"], ENTRY), { exitCode: 0, output: "work/node-setup · draft" });
  assert.deepEqual(
    run(["edit", "node-setup", "--section", "Steps", "--small-fix"], "1. Install Node.\n"),
    { exitCode: 0, output: "work/node-setup · draft" },
  );
  assert.deepEqual(run(["approve", "node-setup", "--json"]), {
    exitCode: 0,
    output: JSON.stringify({ shelf: "work", id: "node-setup", status: "approved" }, null, 2),
  });
  assert.deepEqual(run(["archive", "work/node-setup"]), { exitCode: 0, output: "work/node-setup · archived" });

  assert.equal(git("log", "--reverse", "--format=%s"), [
    "📝 docs(library): draft node-setup",
    "✏️ fix(library): small fix in node-setup",
    "📝 docs(library): approve node-setup",
    "📝 docs(library): archive node-setup",
    "",
  ].join("\n"));
  for (const commit of git("log", "--format=%H").trim().split("\n")) {
    assert.equal(git("show", "--name-only", "--format=", commit), "entries/node-setup.md\n");
  }
  assert.equal(git("status", "--porcelain", "--", "unrelated.txt"), "?? unrelated.txt\n");
  assert.equal(
    readFileSync(join(shelf, "entries/node-setup.md"), "utf8"),
    ENTRY.replace("status: draft\ntags: setup", "status: archived\ntags: setup\ncreated: 2026-11-17\nreviewed: 2026-11-17").replace("1. Instal Node.", "1. Install Node."),
  );
  assert.equal(run(["check"]).exitCode, 0);
});

test("a failed commit keeps the file, exits 4, and names the commit without a path", () => {
  assert.equal(run(["init", "work", shelf]).exitCode, 0);
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.invalid");
  git("config", "commit.gpgsign", "false");
  git("config", "core.hooksPath", ".git/hooks");
  mkdirSync(join(shelf, ".git/hooks"), { recursive: true });
  writeFileSync(join(shelf, ".git/hooks/pre-commit"), "#!/bin/sh\necho blocked by hook >&2\nexit 1\n", { mode: 0o755 });

  const result = run(["add", "how-to", "node-setup"], ENTRY);
  assert.equal(result.exitCode, 4);
  assert.match(result.output, /^ERROR: commit failed; the change is written but not committed: could not commit work\/node-setup: blocked by hook$/);

  const json = run(["add", "how-to", "other-setup", "--json"], ENTRY);
  assert.equal(json.exitCode, 4);
  assert.deepEqual(JSON.parse(json.output), {
    error: {
      code: "not-committed",
      message: "commit failed; the change is written but not committed: could not commit work/other-setup: blocked by hook",
      details: { shelf: "work", id: "other-setup", status: "draft" },
    },
  });
  assert.ok(existsSync(join(shelf, "entries/other-setup.md")));
  assert.equal(
    readFileSync(join(shelf, "entries/node-setup.md"), "utf8"),
    ENTRY.replace("tags: setup\n---", "tags: setup\ncreated: 2026-11-17\n---"),
  );
});

test("init resolves a relative path against the current directory and registers it as absolute", () => {
  const folder = join(temporary, "projects");
  mkdirSync(folder);
  const previous = process.cwd();
  process.chdir(folder);
  try {
    assert.equal(run(["init", "work", "../data/work"]).exitCode, 0);
  } finally {
    process.chdir(previous);
  }
  const expected = join(realpathSync(temporary), "data/work");
  assert.ok(existsSync(join(expected, ".git")));
  assert.equal(existsSync(join(root, "data")), false);
  assert.deepEqual(new ShelfRegistryFile(root).read().shelves, new Map([["work", expected]]));
  assert.ok(readFileSync(join(root, "local/shelves.toml"), "utf8").includes(`work = ${JSON.stringify(expected)}`));
});
