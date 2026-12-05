import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { main } from "../scripts/library.ts";

Object.assign(process.env, {
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
});

let temporary: string;
let root: string;
let shelf: string;
let remote: string;
let registryFile: string;

beforeEach(() => {
  temporary = realpathSync(mkdtempSync(join(tmpdir(), "library-integration-")));
  root = join(temporary, "library");
  shelf = join(temporary, "shelves/work");
  remote = join(temporary, "remotes/work.git");
  process.env.XDG_CONFIG_HOME = join(temporary, "config");
  registryFile = join(temporary, "config/nautilus-library/shelves.json");
  mkdirSync(join(root, "templates"), { recursive: true });
  writeFileSync(join(root, "templates/tags.toml"), 'setup = "Installing tools."\n');
  execFileSync("git", ["init", "--quiet", "--bare", remote]);
});

afterEach(() => rmSync(temporary, { recursive: true, force: true }));

function git(...args: string[]): string {
  return execFileSync("git", ["-C", shelf, ...args], { encoding: "utf8" });
}

function capture(args: string[], stdin = ""): { exitCode: number; output: string } {
  const lines: string[] = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (...values: unknown[]) => lines.push(values.map(String).join(" "));
  console.error = (...values: unknown[]) => lines.push(values.map(String).join(" "));
  try {
    const exitCode = main(args, root, new Date("2026-11-17T09:00:00.000Z"), { readStdin: () => stdin });
    return { exitCode, output: lines.join("\n") };
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
}

/** Runs a command and checks that its output names no temporary path. */
function run(args: string[], stdin = ""): { exitCode: number; output: string } {
  const result = capture(args, stdin);
  assert.equal(result.output.includes(temporary), false, `output contains a temporary path: ${result.output}`);
  return result;
}

function createWork(): void {
  assert.deepEqual(run(["shelf", "create", "work", "--path", shelf, "--remote", remote]), {
    exitCode: 0,
    output: [
      'created Git repository for shelf "work"',
      'created entries folder on shelf "work"',
      'created starter tags for shelf "work"',
    ].join("\n"),
  });
  git("config", "commit.gpgsign", "false");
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

test("shelf create registers the shelf in the config folder, sets origin, and pushes", () => {
  createWork();
  assert.deepEqual(JSON.parse(readFileSync(registryFile, "utf8")), {
    version: 1,
    shelves: { work: { path: shelf, remote } },
  });
  assert.equal(existsSync(join(root, "local")), false);
  assert.equal(git("remote", "get-url", "origin").trim(), remote);
  assert.equal(
    execFileSync("git", ["-C", remote, "log", "--format=%s", "HEAD"], { encoding: "utf8" }),
    "🎉 chore(library): start shelf work\n",
  );
  assert.equal(readFileSync(join(shelf, "tags.toml"), "utf8"), 'setup = "Installing tools."\n');

  const second = run(["shelf", "create", "work", "--path", shelf, "--remote", remote, "--json"]);
  assert.deepEqual(JSON.parse(second.output), { shelf: "work", created: [] });
});

test("shelf create refuses a path inside the Library root and creates nothing", () => {
  const result = run(["shelf", "create", "work", "--path", join(root, "x/work"), "--remote", remote, "--json"]);
  assert.equal(result.exitCode, 3);
  assert.equal(JSON.parse(result.output).error.message, "a shelf must not lie inside the Library root");
  assert.equal(existsSync(join(root, "x")), false);
  assert.equal(existsSync(registryFile), false);
});

test("add, edit --small-fix, approve, and archive each commit one file and push it", () => {
  createWork();
  writeFileSync(join(shelf, "unrelated.txt"), "not part of any write\n");

  assert.deepEqual(run(["add", "how-to", "node-setup", "--shelf", "work"], ENTRY), {
    exitCode: 0,
    output: "work/node-setup · draft",
  });
  assert.deepEqual(run(["edit", "node-setup", "--section", "Steps", "--small-fix"], "1. Install Node.\n"), {
    exitCode: 0,
    output: "work/node-setup · draft",
  });
  assert.deepEqual(run(["approve", "node-setup", "--json"]), {
    exitCode: 0,
    output: JSON.stringify({ shelf: "work", id: "node-setup", status: "approved" }, null, 2),
  });
  assert.deepEqual(run(["archive", "work/node-setup"]), { exitCode: 0, output: "work/node-setup · archived" });

  assert.equal(
    git("log", "--reverse", "--format=%s"),
    [
      "🎉 chore(library): start shelf work",
      "📝 docs(library): draft node-setup",
      "✏️ fix(library): small fix in node-setup",
      "📝 docs(library): approve node-setup",
      "📝 docs(library): archive node-setup",
      "",
    ].join("\n"),
  );
  for (const commit of git("log", "--format=%H").trim().split("\n").slice(0, -1)) {
    assert.equal(git("show", "--name-only", "--format=", commit), "entries/node-setup.md\n");
  }
  assert.equal(
    execFileSync("git", ["-C", remote, "rev-parse", "HEAD"], { encoding: "utf8" }),
    git("rev-parse", "HEAD"),
  );
  assert.equal(git("status", "--porcelain", "--", "unrelated.txt"), "?? unrelated.txt\n");
  assert.equal(
    readFileSync(join(shelf, "entries/node-setup.md"), "utf8"),
    ENTRY.replace(
      "status: draft\ntags: setup",
      "status: archived\ntags: setup\ncreated: 2026-11-17\nreviewed: 2026-11-17",
    ).replace("1. Instal Node.", "1. Install Node."),
  );
  assert.equal(run(["check"]).exitCode, 0);
});

test("a failed commit keeps the file, exits 4, and names the commit without a path", () => {
  createWork();
  git("config", "core.hooksPath", ".git/hooks");
  mkdirSync(join(shelf, ".git/hooks"), { recursive: true });
  writeFileSync(join(shelf, ".git/hooks/pre-commit"), "#!/bin/sh\necho blocked by hook >&2\nexit 1\n", { mode: 0o755 });

  const result = run(["add", "how-to", "node-setup", "--shelf", "work"], ENTRY);
  assert.equal(result.exitCode, 4);
  assert.match(
    result.output,
    /^ERROR: commit failed; the change is written but not committed: could not commit work\/node-setup: blocked by hook$/,
  );

  const json = run(["add", "how-to", "other-setup", "--shelf", "work", "--json"], ENTRY);
  assert.equal(json.exitCode, 4);
  assert.deepEqual(JSON.parse(json.output), {
    error: {
      code: "not-committed",
      message:
        "commit failed; the change is written but not committed: could not commit work/other-setup: blocked by hook",
      details: { shelf: "work", id: "other-setup", status: "draft" },
    },
  });
  assert.ok(existsSync(join(shelf, "entries/other-setup.md")));
  assert.equal(
    readFileSync(join(shelf, "entries/node-setup.md"), "utf8"),
    ENTRY.replace("tags: setup\n---", "tags: setup\ncreated: 2026-11-17\n---"),
  );
});

test("shelf create resolves a relative path against the current directory and registers it as absolute", () => {
  const folder = join(temporary, "projects");
  mkdirSync(folder);
  const previous = process.cwd();
  process.chdir(folder);
  try {
    assert.equal(run(["shelf", "create", "work", "--path", "../data/work", "--remote", remote]).exitCode, 0);
  } finally {
    process.chdir(previous);
  }
  const expected = join(temporary, "data/work");
  assert.ok(existsSync(join(expected, ".git")));
  assert.equal(existsSync(join(root, "data")), false);
  assert.deepEqual(JSON.parse(readFileSync(registryFile, "utf8")).shelves, { work: { path: expected, remote } });
});

test("shelf clone registers a remote's shelf so find returns its entries, and refuses a folder that is not empty", () => {
  createWork();
  assert.equal(run(["add", "how-to", "node-setup", "--shelf", "work"], ENTRY).exitCode, 0);

  const copy = join(temporary, "second-machine/work");
  process.env.XDG_CONFIG_HOME = join(temporary, "second-config");
  assert.deepEqual(run(["shelf", "clone", "work", "--path", copy, "--remote", remote]), {
    exitCode: 0,
    output: 'created clone of shelf "work"\nregistered shelf "work"',
  });
  assert.deepEqual(run(["find", "Node"]), {
    exitCode: 0,
    output: "work/node-setup · how-to · draft · Install Node on a new machine.",
  });

  const full = join(temporary, "full");
  mkdirSync(full);
  writeFileSync(join(full, "note.txt"), "x");
  const refused = run(["shelf", "clone", "other", "--path", full, "--remote", remote, "--json"]);
  assert.equal(refused.exitCode, 3);
  assert.equal(JSON.parse(refused.output).error.code, "refused");
  assert.equal(
    JSON.parse(readFileSync(join(temporary, "second-config/nautilus-library/shelves.json"), "utf8")).shelves.other,
    undefined,
  );
});

test("the first command migrates local/shelves.toml once; a shelf without a remote warns until one is set", () => {
  createWork();
  rmSync(registryFile);
  git("remote", "remove", "origin");
  const privateShelf = join(temporary, "shelves/private");
  execFileSync("git", ["init", "--quiet", privateShelf]);
  mkdirSync(join(root, "local"));
  writeFileSync(
    join(root, "local/shelves.toml"),
    `default = "work"\n\n[shelves]\nwork = "${shelf}"\nprivate = "${privateShelf}"\n`,
  );

  const first = capture(["find", "--json"]);
  assert.equal(first.exitCode, 0);
  const migrations = first.output.split("\n").filter((line) => line.includes("moved the shelf registry"));
  assert.equal(migrations.length, 1);
  assert.match(
    migrations[0],
    new RegExp(`^WARNING: moved the shelf registry from local/shelves.toml to ${registryFile.replaceAll("/", "\\/")};`),
  );
  assert.deepEqual(JSON.parse(readFileSync(registryFile, "utf8")), {
    version: 1,
    shelves: { work: { path: shelf, remote: null }, private: { path: privateShelf, remote: null } },
  });

  const second = run(["find"]);
  assert.equal(second.output.includes("moved the shelf registry"), false);
  assert.match(
    second.output,
    /^WARNING: work: shelf has no remote and is not synced; add one with `library shelf remote work <url>`$/m,
  );
  rmSync(join(root, "local/shelves.toml"));
  assert.equal(run(["shelf", "list", "--json"]).exitCode, 0);
  assert.equal(JSON.parse(readFileSync(registryFile, "utf8")).shelves.private.remote, null);

  assert.match(run(["add", "how-to", "offline", "--shelf", "work"], ENTRY).output, /work: shelf has no remote/);
  assert.deepEqual(run(["shelf", "remote", "work", remote]), { exitCode: 0, output: 'set the remote of shelf "work"' });
  assert.equal(git("remote", "get-url", "origin").trim(), remote);
  assert.equal(run(["find", "--shelf", "work"]).output.includes("WARNING"), false);
});
