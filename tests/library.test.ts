import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, test } from "node:test";
import { FileStore } from "../src/adapters/file-store.ts";
import { GitCli } from "../src/adapters/git-cli.ts";
import { ShelfRegistryJson } from "../src/adapters/shelf-registry.ts";
import { SyncStateFile } from "../src/adapters/sync-state.ts";
import type { LibraryEnvironment } from "../src/commands/ports.ts";
import { checkLibrary } from "../src/commands/check.ts";
import { configFolder, main } from "../scripts/library.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
Object.assign(process.env, {
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
});
const TYPE_SECTIONS: Record<string, string[]> = {
  concept: ["What it is", "How it works", "Related"],
  "how-to": ["Goal", "Prerequisites", "Steps", "Check"],
  spike: ["Question", "Answer", "Evidence", "Limits"],
  reference: ["Facts", "Source"],
  troubleshooting: ["Symptom", "Cause", "Fix"],
  contact: ["Role", "Reach", "Ask about"],
  meeting: ["Topics", "Decisions", "Actions"],
  snippet: ["Purpose", "Code", "Notes"],
};

let temporary: string;
let root: string;
let workPath: string;

function write(path: string, content: string, base = root): string {
  const fullPath = join(base, path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content, "utf8");
  return fullPath;
}

function entryMarkdown(
  type: string,
  title: string,
  overrides: Record<string, string | string[]> = {},
  sections = TYPE_SECTIONS[type],
): string {
  const metadata: Record<string, string | string[]> = {
    type,
    summary: `${title} summary.`,
    status: "draft",
    ...overrides,
  };
  if (metadata.status === "approved" && !metadata.reviewed) metadata.reviewed = "2026-01-01";
  const frontmatter = Object.entries(metadata)
    .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : value}`)
    .join("\n");
  return `---\n${frontmatter}\n---\n\n# ${title}\n\n${sections.map((section) => `## ${section}\nContent for ${section}.`).join("\n\n")}\n`;
}

/** The registry in the test's config folder. */
function registry(libraryRoot = root): ShelfRegistryJson {
  return new ShelfRegistryJson(libraryRoot, configFolder());
}

/** A local bare repository to stand in for a shelf's remote. */
function bareRemote(name: string): string {
  const remote = join(temporary, "remotes", `${name}.git`);
  if (!existsSync(remote)) execFileSync("git", ["init", "--quiet", "--bare", remote]);
  return remote;
}

/** Creates a Git shelf with a bare remote as its origin and registers it. */
function registerShelf(name: string, path: string): void {
  mkdirSync(path, { recursive: true });
  execFileSync("git", ["init", "--quiet", path]);
  const remote = bareRemote(name);
  execFileSync("git", ["-C", path, "remote", "add", "origin", remote]);
  assert.deepEqual(registry().register(name, path, remote), {});
}

function environment(libraryRoot = root): LibraryEnvironment {
  const shelfRegistry = registry(libraryRoot);
  return {
    registry: shelfRegistry,
    syncState: new SyncStateFile(configFolder()),
    clock: { now: () => Date.now() },
    syncIntervalMs: 15 * 60 * 1000,
    openShelf(name, path) {
      const shelves = new Map(
        [...shelfRegistry.read().shelves].map(([shelf, registration]) => [shelf, registration.path]),
      );
      shelves.set(name, path);
      const git = new GitCli(name, path);
      return { git, store: new FileStore(libraryRoot, name, path, shelves, () => git.isRepository()) };
    },
  };
}

function makeFixture(): void {
  temporary = mkdtempSync(join(tmpdir(), "library-test-"));
  root = join(temporary, "library");
  workPath = join(temporary, "work-shelf");
  process.env.XDG_CONFIG_HOME = join(temporary, "config");
  write("templates/tags.toml", 'setup = "Installing tools."\nauth = "Authentication."\ncaching = "Caching data."\n');
  registerShelf("work", workPath);
  write("tags.toml", readFileSync(join(root, "templates/tags.toml"), "utf8"), workPath);

  write(
    "entries/alpha-setup.md",
    entryMarkdown("how-to", "Install Widget", {
      status: "approved",
      reviewed: "2025-09-14",
      systems: ["platform"],
      repositories: ["client-lib"],
      externals: ["identity-provider"],
      tags: ["setup", "auth"],
      sonar: "unchecked-spike-id",
    }),
    workPath,
  );
  write("entries/cache-concept.md", entryMarkdown("concept", "Understand Caching", { tags: ["caching"] }), workPath);
  write(
    "entries/fresh-reference.md",
    entryMarkdown("reference", "Fresh Reference", {
      status: "approved",
      reviewed: "2025-09-16",
    }),
    workPath,
  );
  write("entries/old-spike.md", entryMarkdown("spike", "Old Spike", { status: "archived" }), workPath);
  write("entries/fix-troubleshooting.md", entryMarkdown("troubleshooting", "Fix a Problem"), workPath);
}

function capture<T>(action: () => T): { result: T; output: string[]; errors: string[] } {
  const output: string[] = [];
  const errors: string[] = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (...values: unknown[]) => output.push(values.map(String).join(" "));
  console.error = (...values: unknown[]) => errors.push(values.map(String).join(" "));
  try {
    return { result: action(), output, errors };
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
}

beforeEach(makeFixture);
afterEach(() => rmSync(temporary, { recursive: true, force: true }));

describe("Library check", () => {
  test("accepts entries built from every template", () => {
    for (const type of Object.keys(TYPE_SECTIONS)) {
      const template = readFileSync(join(REPO_ROOT, "templates", `${type}.md`), "utf8")
        .replace("summary: <one-line answer this entry gives>", `summary: A test ${type} entry.`)
        .replace(/^# <[^>\n]*>$/m, `# Test ${type} entry`)
        .replace(/^date: <[^>\n]*>$/m, "date: 2026-11-16")
        .replace(/^contacts: <[^>\n]*>$/m, "contacts: contact-entry")
        .replace(/^attendees: <[^>\n]*>$/m, "attendees: Erika Muster, Max Mustermann")
        .replace("```<language>", "```bash")
        .replace(/^<[^>\n]*>$/gm, "Template content.");
      assert.equal(template.includes("<"), false, `${type} template has an unfilled placeholder`);
      write(`entries/${type}-entry.md`, template, workPath);
    }
    assert.deepEqual(checkLibrary(environment()).result, { errors: [], warnings: [] });
  });

  test("reports shelf-labelled file, field, ID, and tag errors", () => {
    write("entries/Bad_ID.md", entryMarkdown("concept", "Bad ID"), workPath);
    write("entries/notes.txt", "not an entry\n", workPath);
    write(
      "entries/broken.md",
      [
        "---",
        "type: unknown",
        "summary:   ",
        "status: paused",
        "extra: value",
        "---",
        "# Broken",
        "",
        "## Unexpected",
        "Content.",
      ].join("\n"),
      workPath,
    );
    write(
      "entries/bad-ids.md",
      entryMarkdown("reference", "Bad IDs", {
        systems: ["Platform"],
        repositories: ["Client_Lib"],
        externals: ["identity provider"],
        tags: ["missing-tag"],
      }),
      workPath,
    );
    const { result } = checkLibrary(environment());
    assert.ok(result.errors.some((error) => error.includes("shelf work: found a file that is not Markdown")));
    assert.ok(result.errors.some((error) => error.includes('work/Bad_ID: ID "Bad_ID" is not lowercase kebab-case')));
    assert.ok(result.errors.some((error) => error.includes('work/broken: unknown frontmatter field "extra"')));
    assert.ok(
      result.errors.some((error) => error.includes('work/bad-ids: tag "missing-tag" is not defined on shelf work')),
    );
  });

  test("checks tags and links within each shelf", () => {
    const privatePath = join(temporary, "private-shelf");
    mkdirSync(privatePath, { recursive: true });
    execFileSync("git", ["init", "--quiet", privatePath]);
    registry().register("private", privatePath, bareRemote("private"));
    write("tags.toml", 'secret = "Private tag."\n', privatePath);
    write("entries/private-entry.md", entryMarkdown("reference", "Private Entry"), privatePath);
    write(
      "entries/cross-link.md",
      entryMarkdown("reference", "Cross Link", { tags: ["secret"] }).replace(
        "## Source\nContent for Source.",
        "## Source\n[Private](../../private-shelf/entries/private-entry.md)",
      ),
      workPath,
    );
    write(
      "entries/symlink-link.md",
      entryMarkdown("reference", "Symlink Link").replace(
        "## Source\nContent for Source.",
        "## Source\n[Private](linked.md)",
      ),
      workPath,
    );
    symlinkSync(join(privatePath, "entries/private-entry.md"), join(workPath, "entries/linked.md"));

    const result = checkLibrary(environment());
    assert.ok(
      result.result.errors.some((error) =>
        error.includes('work/cross-link: tag "secret" is not defined on shelf work'),
      ),
    );
    assert.ok(
      result.result.errors.some((error) =>
        error.includes("work/cross-link: relative entry link points to shelf private"),
      ),
    );
    assert.ok(
      result.result.errors.some((error) =>
        error.includes("work/symlink-link: relative entry link points to shelf private"),
      ),
    );
    assert.ok(result.result.errors.every((error) => !error.includes(temporary)));
  });

  test("reports missing shelves, warns about no shelves, and ignores a data folder", () => {
    const privatePath = join(temporary, "private-shelf");
    registry().register("private", privatePath, bareRemote("private"));
    const check = capture(() => main(["check", "--shelf", "private"], root));
    assert.equal(check.result, 3);
    assert.ok(check.output.includes("ERROR: private: shelf is missing"));
    const shelves = capture(() => main(["shelf", "list", "--json"], root));
    assert.equal(JSON.parse(shelves.output.join("\n")).shelves[1].status, "missing");

    rmSync(join(configFolder(), "shelves.json"));
    mkdirSync(join(root, "data"));
    const empty = capture(() => main(["check", "--json"], root));
    assert.equal(empty.result, 0);
    assert.deepEqual(JSON.parse(empty.output.join("\n")).warnings, [
      "no shelves; create one with `library shelf create <name> --path <path> --remote <url>`",
    ]);
  });

  test("does not show shelf paths in command output or input errors", () => {
    const output = capture(() => main(["find", "--json"], root));
    assert.equal(output.result, 0);
    assert.equal(JSON.stringify({ stdout: output.output, stderr: output.errors }).includes(workPath), false);

    for (const args of [
      ["shelf", "create", workPath],
      ["shelf", "create", "work", "--path", workPath],
      ["find", "--shelf", workPath],
      ["find", "--type", workPath],
      ["show", workPath],
    ]) {
      const rejected = capture(() => main(args, root));
      assert.equal(JSON.stringify({ stdout: rejected.output, stderr: rejected.errors }).includes(workPath), false);
    }
  });
});

describe("Library commands", () => {
  test("shelf create makes independent shelves, keeps the registry outside the checkout, and leaves it clean", () => {
    const integrationRoot = join(temporary, "integration-library");
    const externalShelf = join(temporary, "x");
    process.env.XDG_CONFIG_HOME = join(temporary, "integration-config");
    mkdirSync(integrationRoot, { recursive: true });
    write("templates/tags.toml", 'setup = "Installing tools."\n', integrationRoot);
    write(".gitignore", "/local/\n", integrationRoot);
    execFileSync("git", ["init", "--quiet"], { cwd: integrationRoot });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: integrationRoot });
    execFileSync("git", ["config", "user.email", "test@example.invalid"], { cwd: integrationRoot });
    execFileSync("git", ["add", ".gitignore", "templates/tags.toml"], { cwd: integrationRoot });
    execFileSync("git", ["-c", "commit.gpgsign=false", "commit", "--quiet", "-m", "test fixture"], {
      cwd: integrationRoot,
    });
    const create = (name: string, path: string) =>
      capture(() =>
        main(["shelf", "create", name, "--path", path, "--remote", bareRemote(`integration-${name}`)], integrationRoot),
      );

    const work = create("work", externalShelf);
    assert.equal(work.result, 0, work.errors.join("\n"));
    assert.ok(existsSync(join(externalShelf, ".git")));
    assert.ok(existsSync(join(externalShelf, "entries")));
    assert.ok(existsSync(join(externalShelf, "tags.toml")));
    assert.deepEqual(registry(integrationRoot).read().shelves.get("work"), {
      path: realpathSync(externalShelf),
      remote: bareRemote("integration-work"),
    });

    const privateShelfPath = join(temporary, "private-init-shelf");
    const privateShelf = create("private", privateShelfPath);
    assert.equal(privateShelf.result, 0);
    assert.ok(existsSync(join(privateShelfPath, ".git")));
    assert.equal(
      execFileSync("git", ["status", "--porcelain", "--ignored"], { cwd: integrationRoot, encoding: "utf8" }),
      "",
    );

    const registryFile = join(configFolder(), "shelves.json");
    const registryBefore = readFileSync(registryFile, "utf8");
    const shelfHead = execFileSync("git", ["-C", externalShelf, "rev-parse", "HEAD"], { encoding: "utf8" });
    const rerun = create("work", externalShelf);
    assert.equal(rerun.result, 0);
    assert.equal(readFileSync(registryFile, "utf8"), registryBefore);
    assert.equal(execFileSync("git", ["-C", externalShelf, "rev-parse", "HEAD"], { encoding: "utf8" }), shelfHead);
  });

  test("preserves existing shelf files and refuses invalid Git metadata", () => {
    const existing = join(temporary, "existing-shelf");
    mkdirSync(existing, { recursive: true });
    write("tags.toml", 'custom = "Keep this tag."\n', existing);
    const init = capture(() =>
      main(["shelf", "create", "notes", "--path", existing, "--remote", bareRemote("notes")], root),
    );
    assert.equal(init.result, 0);
    assert.equal(readFileSync(join(existing, "tags.toml"), "utf8"), 'custom = "Keep this tag."\n');
    assert.ok(existsSync(join(existing, "entries")));

    const invalid = join(temporary, "invalid-shelf");
    mkdirSync(invalid, { recursive: true });
    write(".git", "not Git metadata", invalid);
    const invalidInit = capture(() =>
      main(["shelf", "create", "private", "--path", invalid, "--remote", bareRemote("private")], root),
    );
    assert.equal(invalidInit.result, 4);
    assert.equal(readFileSync(join(invalid, ".git"), "utf8"), "not Git metadata");
    assert.equal(registry().read().shelves.has("private"), false);
    assert.equal(JSON.stringify({ stdout: invalidInit.output, stderr: invalidInit.errors }).includes(invalid), false);
  });

  test("searches, shows, and lists shelf-qualified entries", () => {
    const found = capture(() => main(["find", "--json"], root));
    assert.equal(found.result, 0);
    const entries = JSON.parse(found.output.join("\n")).entries as Array<{ shelf: string; id: string }>;
    assert.deepEqual(
      entries.map((item) => `${item.shelf}/${item.id}`),
      ["work/alpha-setup", "work/cache-concept", "work/fix-troubleshooting", "work/fresh-reference"],
    );
    assert.ok(entries.every((item) => !item.id.includes("/")));
    const line = capture(() => main(["list", "--status", "draft"], root));
    assert.ok(line.output.every((item) => item.startsWith("work/")));

    const shown = capture(() => main(["show", "work/alpha-setup"], root));
    assert.equal(shown.result, 0);
    assert.equal(shown.output[0], "work/alpha-setup");
  });

  test("resolves the Library root when called from another directory", () => {
    mkdirSync(join(root, "scripts"));
    copyFileSync(join(REPO_ROOT, "scripts/library.ts"), join(root, "scripts/library.ts"));
    cpSync(join(REPO_ROOT, "src"), join(root, "src"), { recursive: true });
    symlinkSync(join(REPO_ROOT, "node_modules"), join(root, "node_modules"));
    const otherDirectory = mkdtempSync(join(tmpdir(), "library-cwd-"));
    try {
      const output = execFileSync(
        process.execPath,
        [realpathSync(join(root, "scripts/library.ts")), "find", "--json"],
        {
          cwd: otherDirectory,
          encoding: "utf8",
        },
      );
      const payload = JSON.parse(output);
      assert.deepEqual(
        payload.entries.map((item: { id: string }) => item.id),
        ["alpha-setup", "cache-concept", "fix-troubleshooting", "fresh-reference"],
      );
    } finally {
      rmSync(otherDirectory, { recursive: true, force: true });
    }
  });
});

/** Runs the CLI against the fixture and returns its exit code and output. */
function runCli(args: string[], options: { environment?: LibraryEnvironment; stdin?: string | undefined } = {}) {
  const { result, output, errors } = capture(() =>
    main(
      args,
      root,
      new Date("2026-03-31T12:00:00.000Z"),
      { readStdin: () => options.stdin ?? "" },
      options.environment ?? environment(),
    ),
  );
  return { exitCode: result, stdout: output.join("\n"), stderr: errors.join("\n") };
}

describe("shelves inside the Library root", () => {
  test("shelf list flags only the inside shelf, warns once, and find and add still work on it", () => {
    const insidePath = join(root, "local/inside");
    registerShelf("inside", insidePath);
    for (const [key, value] of [
      ["user.name", "Test"],
      ["user.email", "test@example.invalid"],
      ["commit.gpgsign", "false"],
    ]) {
      execFileSync("git", ["-C", insidePath, "config", key, value]);
    }
    write("tags.toml", 'setup = "Installing tools."\n', insidePath);
    write("entries/inside-note.md", entryMarkdown("reference", "Inside Note"), insidePath);

    const json = runCli(["shelf", "list", "--json"]);
    assert.equal(json.exitCode, 0);
    assert.deepEqual(JSON.parse(json.stdout).shelves, [
      { name: "work", entries: 5, status: "ok", has_remote: true, inside_library_root: false },
      { name: "inside", entries: 1, status: "ok", has_remote: true, inside_library_root: true },
    ]);

    const text = runCli(["shelf", "list"]);
    assert.equal(text.exitCode, 0);
    assert.equal(text.stderr, "WARNING: shelf inside lies inside the Library root; a shelf must lie outside it");

    const found = runCli(["find", "Inside", "--shelf", "inside", "--json"]);
    assert.equal(found.exitCode, 0);
    assert.deepEqual(
      JSON.parse(found.stdout).entries.map((entry: { id: string }) => entry.id),
      ["inside-note"],
    );
    const added = runCli(["add", "how-to", "inside-setup", "--shelf", "inside"], {
      stdin: entryMarkdown("how-to", "Inside Setup", { tags: ["setup"] }),
    });
    assert.equal(added.exitCode, 0, added.stderr);
    assert.equal(added.stdout, "inside/inside-setup · draft");
  });
});

describe("library command", () => {
  test("runs through a symbolic link from another folder like the script", () => {
    for (const folder of ["bin", "scripts", "src"])
      cpSync(join(REPO_ROOT, folder), join(root, folder), { recursive: true });
    copyFileSync(join(REPO_ROOT, "package.json"), join(root, "package.json"));
    symlinkSync(join(REPO_ROOT, "node_modules"), join(root, "node_modules"));
    const linkFolder = join(temporary, "local-bin");
    mkdirSync(linkFolder);
    symlinkSync(join(root, "bin/library.js"), join(linkFolder, "library"));
    const otherDirectory = join(temporary, "elsewhere");
    mkdirSync(otherDirectory);

    const linked = execFileSync(join(linkFolder, "library"), ["shelf", "list", "--json"], {
      cwd: otherDirectory,
      encoding: "utf8",
    });
    const script = execFileSync(process.execPath, ["scripts/library.ts", "shelf", "list", "--json"], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(linked, script);
    assert.deepEqual(
      JSON.parse(linked).shelves.map((shelf: { name: string }) => shelf.name),
      ["work"],
    );
    // main runs exactly once: one JSON document.
    assert.equal(linked.split("\n}\n").length, 2);
  });
});

describe("typed errors", () => {
  const cases = [
    {
      category: "usage",
      args: ["find", "--unknown"],
      code: "usage",
      message: "unknown option for find: --unknown",
      details: {},
      exitCode: 1,
    },
    {
      category: "not found",
      args: ["show", "missing-entry"],
      code: "entry-not-found",
      message: "unknown entry ID: missing-entry",
      details: { id: "missing-entry" },
      exitCode: 2,
    },
    {
      category: "refused",
      args: ["approve", "old-spike"],
      code: "refused",
      message: "cannot approve work/old-spike: the entry is archived",
      details: { shelf: "work", id: "old-spike", errors: ["cannot approve work/old-spike: the entry is archived"] },
      exitCode: 3,
    },
    {
      category: "external",
      args: ["shelf", "list"],
      code: "external",
      message: "the shelf registry is not valid JSON",
      details: {},
      exitCode: 4,
      brokenRegistry: true,
    },
  ];

  for (const item of cases) {
    test(`a ${item.category} failure prints an error object with --json and ERROR: with its message without, and exits ${item.exitCode}`, () => {
      if (item.brokenRegistry) writeFileSync(join(configFolder(), "shelves.json"), "{ not valid\n");
      const json = runCli([...item.args, "--json"]);
      assert.equal(json.exitCode, item.exitCode);
      assert.deepEqual(JSON.parse(json.stdout), {
        error: { code: item.code, message: item.message, details: item.details },
      });
      assert.equal(json.stderr, "");

      const text = runCli(item.args);
      assert.equal(text.exitCode, item.exitCode);
      assert.equal(text.stdout, "");
      assert.equal(text.stderr, `ERROR: ${item.message}`);
    });
  }

  test("an unexpected error is external, says only command failed, and has no details", () => {
    const failing = environment();
    const openShelf = failing.openShelf.bind(failing);
    failing.openShelf = (name, path) => {
      const adapters = openShelf(name, path);
      adapters.store.load = () => {
        throw new Error(`cannot read ${workPath}/entries`);
      };
      return adapters;
    };
    const json = runCli(["find", "--json"], { environment: failing });
    assert.equal(json.exitCode, 4);
    assert.deepEqual(JSON.parse(json.stdout), { error: { code: "external", message: "command failed", details: {} } });
    const text = runCli(["find"], { environment: failing });
    assert.equal(text.exitCode, 4);
    assert.equal(text.stderr, "ERROR: command failed");
    assert.equal(`${json.stdout}${text.stderr}`.includes(workPath), false);
  });

  test("check with errors prints its report and exits 3", () => {
    write("entries/broken.md", entryMarkdown("concept", "Broken", { status: "paused" }), workPath);
    const text = runCli(["check"]);
    assert.equal(text.exitCode, 3);
    assert.ok(text.stdout.includes('ERROR: work/broken: invalid status "paused"'));
    const json = runCli(["check", "--json"]);
    assert.equal(json.exitCode, 3);
    const report = JSON.parse(json.stdout) as { ok: boolean; errors: string[] };
    assert.equal(report.ok, false);
    assert.ok(report.errors.includes('work/broken: invalid status "paused"'));
  });

  test("add, edit, and check errors do not show store paths", () => {
    const brokenEntry = entryMarkdown("how-to", "Incomplete How-to", {}, ["Goal", "Prerequisites", "Steps"]);
    write("entries/broken-entry.md", brokenEntry, workPath);

    const blockedPath = join(temporary, "blocked-shelf");
    registerShelf("blocked", blockedPath);
    write("tags.toml", 'setup = "Installing tools."\n', blockedPath);
    const entriesPath = join(blockedPath, "entries");
    mkdirSync(entriesPath);
    chmodSync(entriesPath, 0);
    let unreadable = false;
    try {
      readdirSync(entriesPath);
    } catch {
      unreadable = true;
    }
    if (!unreadable) {
      chmodSync(entriesPath, 0o700);
      rmSync(entriesPath, { recursive: true });
      writeFileSync(entriesPath, "entries cannot be read\n");
    }

    const cases: Array<{ name: string; args: string[]; input?: string }> = [
      { name: "add", args: ["add", "how-to", "new-entry", "--shelf", "work"], input: brokenEntry },
      { name: "edit", args: ["edit", "alpha-setup"], input: brokenEntry },
      { name: "check", args: ["check"] },
      { name: "unreadable entries", args: ["check", "--shelf", "blocked"] },
    ];
    const captured: string[] = [];
    try {
      for (const item of cases) {
        for (const json of [false, true]) {
          const result = runCli([...item.args, ...(json ? ["--json"] : [])], { stdin: item.input });
          assert.equal(result.exitCode, 3);
          captured.push(result.stdout, result.stderr);
          const output = `${result.stdout}\n${result.stderr}`.replaceAll('\\"', '"');
          if (item.name === "add" || item.name === "edit") {
            const id = item.name === "add" ? "new-entry" : "alpha-setup";
            assert.ok(output.includes(`work/${id}: missing section "Check"`), `${item.name} ${json}: ${output}`);
          } else if (item.name === "check") {
            assert.ok(output.includes('work/broken-entry: missing section "Check"'));
          } else {
            assert.ok(output.includes("shelf blocked: cannot read entries"));
          }
        }
      }
    } finally {
      if (unreadable) chmodSync(entriesPath, 0o700);
    }
    assert.doesNotMatch(captured.join("\n"), /entries\/|\.md|local\//);
  });
});

describe("specific error codes", () => {
  /** Runs a command with --json and returns its exit code and error object. */
  function failure(args: string[], stdin?: string) {
    const { exitCode, stdout } = runCli([...args, "--json"], { stdin });
    return {
      exitCode,
      error: (JSON.parse(stdout) as { error: { code: string; message: string; details: unknown } }).error,
    };
  }

  test("an unknown entry is entry-not-found with its ID when it is safe to show", () => {
    assert.deepEqual(failure(["show", "missing-entry"]), {
      exitCode: 2,
      error: { code: "entry-not-found", message: "unknown entry ID: missing-entry", details: { id: "missing-entry" } },
    });
    assert.deepEqual(failure(["show", workPath]), {
      exitCode: 2,
      error: { code: "entry-not-found", message: "unknown entry ID", details: {} },
    });
  });

  test("an unknown shelf is shelf-not-found with the registered shelves", () => {
    assert.deepEqual(failure(["find", "--shelf", "other"]), {
      exitCode: 2,
      error: {
        code: "shelf-not-found",
        message: 'unknown shelf "other"; registered shelves: work',
        details: { shelf: "other", registered: ["work"] },
      },
    });
  });

  test("an ID on two shelves is ambiguous-entry with the qualified IDs", () => {
    const privatePath = join(temporary, "private-shelf");
    registerShelf("private", privatePath);
    write("entries/cache-concept.md", entryMarkdown("concept", "Private Caching"), privatePath);
    assert.deepEqual(failure(["show", "cache-concept"]), {
      exitCode: 1,
      error: {
        code: "ambiguous-entry",
        message: 'ambiguous entry ID "cache-concept"; use one of: work/cache-concept, private/cache-concept',
        details: { matches: ["work/cache-concept", "private/cache-concept"] },
      },
    });
  });

  test("add with a missing section is invalid-entry with the errors and writes nothing", () => {
    const missingCheck = entryMarkdown("how-to", "Set up Node", {}, ["Goal", "Prerequisites", "Steps"]);
    assert.deepEqual(failure(["add", "how-to", "node-setup", "--shelf", "work"], missingCheck), {
      exitCode: 3,
      error: {
        code: "invalid-entry",
        message: 'work/node-setup: missing section "Check"',
        details: { shelf: "work", id: "node-setup", errors: ['work/node-setup: missing section "Check"'] },
      },
    });
    assert.equal(existsSync(join(workPath, "entries/node-setup.md")), false);
  });
});

describe("help", () => {
  test("prints the help for no arguments, --help, or -h first, and keeps -h usable as a value", () => {
    for (const args of [[], ["--help"], ["-h"], ["--json"]]) {
      const help = runCli(args);
      assert.equal(help.exitCode, 0, args.join(" "));
      assert.match(help.stdout, /^Usage: library \[--json\] <command>\n/);
    }
    const found = runCli(["find", "-h", "--json"]);
    assert.equal(found.exitCode, 0);
    assert.deepEqual(JSON.parse(found.stdout), { entries: [] });
    assert.equal(runCli(["show", "--help"]).exitCode, 1);
  });
});

describe("version", () => {
  const { version } = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")) as { version: string };

  test("prints library and the version from package.json, as text or JSON", () => {
    assert.match(version, /^\d+\.\d+\.\d+$/);
    assert.deepEqual(runCli(["--version"]), { exitCode: 0, stdout: `library ${version}`, stderr: "" });
    const json = runCli(["--version", "--json"]);
    assert.equal(json.exitCode, 0);
    assert.deepEqual(JSON.parse(json.stdout), { module: "library", version });
    assert.equal(JSON.parse(runCli(["describe", "--json"]).stdout).version, version);
  });

  test("keeps the version only in package.json", () => {
    for (const file of ["scripts/library.ts", "src/adapters/cli.ts"]) {
      assert.equal(readFileSync(join(REPO_ROOT, file), "utf8").includes(version), false, file);
    }
  });
});
