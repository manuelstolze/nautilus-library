import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, test } from "node:test";
import { FileStore } from "../src/adapters/file-store.ts";
import { validateLibrary } from "../src/domain/validation.ts";
import { main } from "../scripts/library.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TSX = join(REPO_ROOT, "node_modules/.bin/tsx");
const TYPE_SECTIONS: Record<string, string[]> = {
  concept: ["What it is", "How it works", "Related"],
  "how-to": ["Goal", "Prerequisites", "Steps", "Check"],
  spike: ["Question", "Answer", "Evidence", "Limits"],
  reference: ["Facts", "Source"],
  troubleshooting: ["Symptom", "Cause", "Fix"],
};

let temporary: string;
let root: string;

function write(path: string, content: string): string {
  const fullPath = join(root, path);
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

function makeFixture(): void {
  temporary = mkdtempSync(join(tmpdir(), "library-test-"));
  root = join(temporary, "library");
  mkdirSync(join(root, "data/.git"), { recursive: true });
  writeFileSync(join(root, "data/tags.toml"), 'setup = "Installing tools."\nauth = "Authentication."\ncaching = "Caching data."\n', "utf8");

  write("data/entries/alpha-setup.md", entryMarkdown("how-to", "Install Widget", {
    status: "approved",
    reviewed: "2025-09-14",
    systems: ["platform"],
    repositories: ["client-lib"],
    externals: ["identity-provider"],
    tags: ["setup", "auth"],
    sonar: "unchecked-spike-id",
  }));
  write("data/entries/cache-concept.md", entryMarkdown("concept", "Understand Caching", { tags: ["caching"] }));
  write("data/entries/fresh-reference.md", entryMarkdown("reference", "Fresh Reference", {
    status: "approved",
    reviewed: "2025-09-16",
  }));
  write("data/entries/old-spike.md", entryMarkdown("spike", "Old Spike", { status: "archived" }));
  write("data/entries/fix-troubleshooting.md", entryMarkdown("troubleshooting", "Fix a Problem"));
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
  test("accepts throwaway entries built from every template in a temporary Library", () => {
    for (const type of Object.keys(TYPE_SECTIONS)) {
      const template = readFileSync(join(REPO_ROOT, "templates", `${type}.md`), "utf8")
        .replace("summary: <one-line answer this entry gives>", `summary: A test ${type} entry.`)
        .replace("# <Title>", `# Test ${type} entry`)
        .replace(/^<[^>\n]*>$/gm, "Template content.");
      const id = `${type}-entry`;
      write(`data/entries/${id}.md`, template);
    }
    const store = new FileStore(root);
    const result = validateLibrary(store.load(), (entry, target) => store.linkTarget(entry, target));
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.warnings, []);
  });

  test("accepts each entry type", () => {
    const store = new FileStore(root);
    const result = validateLibrary(store.load(), (entry, target) => store.linkTarget(entry, target));
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.warnings, []);
  });

  test("reports non-Markdown files and invalid entry IDs", () => {
    write("data/entries/Bad_ID.md", entryMarkdown("concept", "Bad ID"));
    write("data/entries/notes.txt", "not an entry\n");
    const store = new FileStore(root);
    const { errors } = validateLibrary(store.load(), (entry, target) => store.linkTarget(entry, target));
    assert.ok(errors.some((error) => error.includes('ID "Bad_ID" is not lowercase kebab-case')));
    assert.ok(errors.some((error) => error.includes("data/entries/notes.txt: file is not Markdown")));
  });

  test("reports missing and unknown fields, invalid values, and missing review dates", () => {
    write("data/entries/broken.md", [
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
    ].join("\n"));
    write("data/entries/unreviewed.md", "---\ntype: concept\nsummary: No review date.\nstatus: approved\n---\n\n# Unreviewed\n\n## What it is\nText.\n\n## How it works\nText.\n\n## Related\nText.\n");
    write("data/entries/missing-fields.md", "---\n---\n\n# Missing\n");
    write("data/entries/missing-summary.md", "---\ntype: concept\nstatus: draft\n---\n\n# Missing Summary\n\n## What it is\nText.\n\n## How it works\nText.\n\n## Related\nText.\n");
    const store = new FileStore(root);
    const { errors } = validateLibrary(store.load(), (entry, target) => store.linkTarget(entry, target));
    assert.ok(errors.some((error) => error.includes('unknown frontmatter field "extra"')));
    assert.ok(errors.some((error) => error.includes('invalid type "unknown"')));
    assert.ok(errors.some((error) => error.includes("summary must not be empty")));
    assert.ok(errors.some((error) => error.includes('invalid status "paused"')));
    assert.ok(errors.some((error) => error.includes("reviewed is required for approved entries")));
    assert.ok(errors.some((error) => error.includes('missing required frontmatter field "type"')));
    assert.ok(errors.some((error) => error.includes('missing required frontmatter field "status"')));
    assert.ok(errors.some((error) => error.includes('missing required frontmatter field "summary"')));
  });

  test("reports a missing title and missing or unknown sections", () => {
    write("data/entries/wrong-sections.md", "---\ntype: how-to\nsummary: Wrong sections.\nstatus: draft\n---\n\n## Goal\nText.\n\n## Extra\nText.\n");
    const store = new FileStore(root);
    const { errors } = validateLibrary(store.load(), (entry, target) => store.linkTarget(entry, target));
    assert.ok(errors.some((error) => error.includes("missing title as the first heading")));
    assert.ok(errors.some((error) => error.includes('missing section "Prerequisites"')));
    assert.ok(errors.some((error) => error.includes('unknown section "Extra"')));
  });

  test("checks the form of each ID field", () => {
    write("data/entries/bad-ids.md", entryMarkdown("reference", "Bad IDs", {
      systems: ["Platform"],
      repositories: ["Client_Lib"],
      externals: ["identity provider"],
    }));
    const checked = capture(() => main(["check"], root));
    assert.equal(checked.result, 1);
    assert.deepEqual(checked.output, [
      'ERROR: data/entries/bad-ids.md: system ID "Platform" is not lowercase kebab-case',
      'ERROR: data/entries/bad-ids.md: repository ID "Client_Lib" is not lowercase kebab-case',
      'ERROR: data/entries/bad-ids.md: external ID "identity provider" is not lowercase kebab-case',
    ]);
  });

  test("accepts well-formed IDs without looking them up", () => {
    write("data/entries/unknown-system.md", entryMarkdown("reference", "Unknown System", { systems: ["unknown-system"] }));
    const checked = capture(() => main(["check", "--json"], root));
    assert.equal(checked.result, 0);
    assert.deepEqual(JSON.parse(checked.output.join("\n")), { ok: true, errors: [], warnings: [] });
  });

  test("checks allowed topic tags", () => {
    write("data/entries/unknown-tag.md", entryMarkdown("reference", "Unknown Tag", { tags: ["missing-tag"] }));
    const store = new FileStore(root);
    const { errors } = validateLibrary(store.load(), (entry, target) => store.linkTarget(entry, target));
    assert.ok(errors.some((error) => error.includes('tag "missing-tag" is not defined in data/tags.toml')));
  });

  test("checks relative entry links and replaced-by rules", () => {
    write("data/entries/replacement.md", entryMarkdown("reference", "Replacement"));
    write("data/entries/broken-links.md", entryMarkdown("concept", "Broken Links", {
      status: "draft",
      "replaced-by": "missing-entry",
    }).replace("## Related\nContent for Related.", "## Related\n[Missing](missing-entry.md)"));
    write("data/entries/not-archived.md", entryMarkdown("concept", "Not Archived", {
      "replaced-by": "replacement",
    }));
    write("data/entries/archived-with-replacement.md", entryMarkdown("concept", "Archived", {
      status: "archived",
      "replaced-by": "replacement",
    }));
    const store = new FileStore(root);
    const { errors } = validateLibrary(store.load(), (entry, target) => store.linkTarget(entry, target));
    assert.ok(errors.some((error) => error.includes('relative entry link "missing-entry.md" does not exist')));
    assert.ok(errors.some((error) => error.includes('replaced-by "missing-entry" does not name an entry')));
    assert.ok(errors.some((error) => error.includes("replaced-by is only allowed on archived entries")));
    assert.ok(!errors.some((error) => error.includes("archived-with-replacement.md: replaced-by")));
  });

  test("warns when data/ is missing or not a Git repository", () => {
    rmSync(join(root, "data/.git"), { recursive: true });
    const unversionedStore = new FileStore(root);
    const unversioned = validateLibrary(unversionedStore.load(), (entry, target) => unversionedStore.linkTarget(entry, target));
    assert.deepEqual(unversioned.errors, []);
    assert.ok(unversioned.warnings.some((warning) => warning.includes("approvals cannot be committed")));

    rmSync(join(root, "data"), { recursive: true });
    const missingStore = new FileStore(root);
    const missing = validateLibrary(missingStore.load(), (entry, target) => missingStore.linkTarget(entry, target));
    assert.deepEqual(missing.errors, []);
    assert.ok(missing.warnings.some((warning) => warning.includes("npm run library -- init")));
  });

  test("reports long entries as warnings without failing check", () => {
    const longBody = `${entryMarkdown("reference", "Long Entry")}\n${"extra line\n".repeat(160)}`;
    write("data/entries/long-entry.md", longBody);
    const store = new FileStore(root);
    const result = validateLibrary(store.load(), (entry, target) => store.linkTarget(entry, target));
    assert.deepEqual(result.errors, []);
    assert.ok(result.warnings.some((warning) => warning.includes("long-entry.md: entry has")));
    const checked = capture(() => main(["check", "--json"], root));
    assert.equal(checked.result, 0);
    assert.equal(JSON.parse(checked.output.join("\n")).ok, true);
  });
});

describe("Library commands", () => {
  test("init sets up data/ from scratch with the starter tags", () => {
    rmSync(join(root, "data"), { recursive: true });
    write("templates/tags.toml", readFileSync(join(REPO_ROOT, "templates/tags.toml"), "utf8"));
    const init = capture(() => main(["init"], root));
    assert.equal(init.result, 0);
    assert.deepEqual(init.output, ["created data/.git", "created data/entries/", "created data/tags.toml"]);
    assert.equal(readFileSync(join(root, "data/tags.toml"), "utf8"), readFileSync(join(REPO_ROOT, "templates/tags.toml"), "utf8"));
    const store = new FileStore(root);
    assert.deepEqual(validateLibrary(store.load(), (entry, target) => store.linkTarget(entry, target)), { errors: [], warnings: [] });
  });

  test("init keeps existing data and creates only what is missing", () => {
    write("templates/tags.toml", 'starter = "Starter tag."\n');
    const rerun = capture(() => main(["init"], root));
    assert.equal(rerun.result, 0);
    assert.deepEqual(rerun.output, ["init: data/ is already set up"]);
    assert.ok(readFileSync(join(root, "data/tags.toml"), "utf8").includes("caching"));

    rmSync(join(root, "data/tags.toml"));
    const partial = capture(() => main(["init", "--json"], root));
    assert.equal(partial.result, 0);
    assert.deepEqual(JSON.parse(partial.output.join("\n")), { ok: true, created: ["data/tags.toml"], errors: [] });
    assert.ok(existsSync(join(root, "data/entries/alpha-setup.md")));
  });

  test("init fails without starter tags", () => {
    rmSync(join(root, "data/tags.toml"));
    const init = capture(() => main(["init"], root));
    assert.equal(init.result, 1);
    assert.ok(init.output.some((line) => line.includes("templates/tags.toml is missing")));
  });

  test("find searches ID, title, and summary and applies every filter", () => {
    const find = (args: string[]) => capture(() => main(["find", ...args, "--json"], root));
    const ids = (args: string[]) => JSON.parse(find(args).output.join("\n")).entries.map((entry: { id: string }) => entry.id);

    assert.deepEqual(ids(["alpha-setup"]), ["alpha-setup"]);
    assert.deepEqual(ids(["Install Widget"]), ["alpha-setup"]);
    assert.deepEqual(ids(["Install Widget summary"]), ["alpha-setup"]);
    assert.deepEqual(ids(["--type", "how-to"]), ["alpha-setup"]);
    assert.deepEqual(ids(["--system", "platform"]), ["alpha-setup"]);
    assert.deepEqual(ids(["--repo", "client-lib"]), ["alpha-setup"]);
    assert.deepEqual(ids(["--external", "identity-provider"]), ["alpha-setup"]);
    assert.deepEqual(ids(["--tag", "auth"]), ["alpha-setup"]);
    assert.deepEqual(ids(["--status", "draft"]), ["cache-concept", "fix-troubleshooting"]);
    assert.ok(!ids([]).includes("old-spike"));
    assert.ok(ids(["--all"]).includes("old-spike"));
    assert.deepEqual(ids(["--status", "archived"]), []);
    assert.deepEqual(ids(["--status", "archived", "--all"]), ["old-spike"]);
  });

  test("show --section prints only the selected section and frontmatter", () => {
    const shown = capture(() => main(["show", "alpha-setup", "--section", "Steps"], root));
    assert.equal(shown.result, 0);
    const output = shown.output.join("\n");
    assert.ok(output.startsWith("---\n"));
    assert.ok(output.includes("type: how-to"));
    assert.ok(output.includes("## Steps"));
    assert.ok(!output.includes("## Goal"));

    const json = capture(() => main(["show", "alpha-setup", "--section", "Steps", "--json"], root));
    const payload = JSON.parse(json.output.join("\n"));
    assert.equal(payload.section, "Steps");
    assert.ok(payload.content.startsWith("## Steps"));
  });

  test("list filters status and stale approved entries against a fixed date", () => {
    const draft = capture(() => main(["list", "--status", "draft"], root));
    assert.ok(draft.output.every((line) => line.includes("draft")));
    assert.deepEqual(draft.output.map((line) => line.split(" · ")[0]), ["cache-concept", "fix-troubleshooting"]);

    const now = new Date("2026-03-15T12:00:00.000Z");
    const stale = capture(() => main(["list", "--stale"], root, now));
    assert.deepEqual(stale.output.map((line) => line.split(" · ")[0]), ["alpha-setup"]);
    const threeMonths = capture(() => main(["list", "--stale", "3"], root, now));
    assert.deepEqual(threeMonths.output.map((line) => line.split(" · ")[0]), ["alpha-setup", "fresh-reference"]);
    const json = capture(() => main(["list", "--status", "approved", "--json"], root, now));
    assert.deepEqual(JSON.parse(json.output.join("\n")).entries.map((entry: { id: string }) => entry.id), ["alpha-setup", "fresh-reference"]);
  });

  test("resolves the Library root when called from another directory", () => {
    // Entries are git-ignored, so run a copy of the script inside the fixture.
    mkdirSync(join(root, "scripts"));
    copyFileSync(join(REPO_ROOT, "scripts/library.ts"), join(root, "scripts/library.ts"));
    cpSync(join(REPO_ROOT, "src"), join(root, "src"), { recursive: true });
    symlinkSync(join(REPO_ROOT, "node_modules"), join(root, "node_modules"));
    const otherDirectory = mkdtempSync(join(tmpdir(), "library-cwd-"));
    try {
      const output = execFileSync(TSX, [realpathSync(join(root, "scripts/library.ts")), "find", "--json"], {
        cwd: otherDirectory,
        encoding: "utf8",
      });
      const payload = JSON.parse(output);
      assert.deepEqual(payload.entries.map((entry: { id: string }) => entry.id), ["alpha-setup", "cache-concept", "fix-troubleshooting", "fresh-reference"]);
    } finally {
      rmSync(otherDirectory, { recursive: true, force: true });
    }
  });
});
