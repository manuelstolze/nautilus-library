import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, test } from "node:test";
import { main } from "../scripts/library.ts";

type GoldenResult = { exitCode: number; stdout: string[]; stderr: string[] };
type Case = { name: string; args: string[]; fixture?: FixtureOptions };
type FixtureOptions = { data?: boolean; git?: boolean; longEntry?: boolean; errors?: boolean; tags?: boolean };

const GOLDEN_PATH = new URL("./golden/outputs.json", import.meta.url);
const CASES: Case[] = [
  { name: "find-no-text", args: ["find"] },
  { name: "find-text", args: ["find", "Widget"] },
  { name: "find-type", args: ["find", "--type", "how-to"] },
  { name: "find-system", args: ["find", "--system", "platform"] },
  { name: "find-repo", args: ["find", "--repo", "client-lib"] },
  { name: "find-external", args: ["find", "--external", "identity-provider"] },
  { name: "find-tag", args: ["find", "--tag", "setup"] },
  { name: "find-status", args: ["find", "--status", "draft"] },
  { name: "find-all", args: ["find", "--all"] },
  { name: "find-invalid-type", args: ["find", "--type", "unknown"] },
  { name: "find-invalid-status", args: ["find", "--status", "paused"] },
  { name: "show-entry", args: ["show", "alpha-setup"] },
  { name: "show-section", args: ["show", "alpha-setup", "--section", "Steps"] },
  { name: "show-unknown-entry", args: ["show", "missing-entry"] },
  { name: "show-unknown-section", args: ["show", "alpha-setup", "--section", "Unknown"] },
  { name: "list-all", args: ["list"] },
  { name: "list-status", args: ["list", "--status", "approved"] },
  { name: "list-stale-default", args: ["list", "--stale"] },
  { name: "list-stale-three-months", args: ["list", "--stale", "3"] },
  { name: "list-invalid-months", args: ["list", "--stale", "nope"] },
  { name: "check-ok", args: ["check"], fixture: { longEntry: false } },
  { name: "check-errors", args: ["check"], fixture: { errors: true } },
  { name: "check-warnings", args: ["check"], fixture: { longEntry: true } },
  { name: "check-no-data", args: ["check"], fixture: { data: false } },
  { name: "check-no-git", args: ["check"], fixture: { git: false } },
  { name: "init-from-scratch", args: ["init"], fixture: { data: false, git: false } },
  { name: "init-already-set-up", args: ["init"] },
  { name: "init-missing-starter-tags", args: ["init"], fixture: { data: false, git: false, tags: false } },
  { name: "usage-unknown-command", args: ["unknown"] },
  { name: "usage-missing-show-id", args: ["show"] },
  { name: "usage-unknown-option", args: ["find", "--unknown"] },
];

let temporary: string;
afterEach(() => rmSync(temporary, { recursive: true, force: true }));

function entry(type: string, title: string, fields: Record<string, string | string[]> = {}, sections: string[] = []): string {
  const metadata: Record<string, string | string[]> = {
    type,
    summary: `${title} summary.`,
    status: "draft",
    ...fields,
  };
  if (metadata.status === "approved" && !metadata.reviewed) metadata.reviewed = "2025-09-14";
  const frontmatter = Object.entries(metadata)
    .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : value}`)
    .join("\n");
  return `---\n${frontmatter}\n---\n\n# ${title}\n\n${sections.map((name) => `## ${name}\nContent for ${name}.`).join("\n\n")}\n`;
}

const sectionsByType: Record<string, string[]> = {
  concept: ["What it is", "How it works", "Related"],
  "how-to": ["Goal", "Prerequisites", "Steps", "Check"],
  spike: ["Question", "Answer", "Evidence", "Limits"],
  reference: ["Facts", "Source"],
  troubleshooting: ["Symptom", "Cause", "Fix"],
};

function write(root: string, path: string, content: string): void {
  const fullPath = join(root, path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content, "utf8");
}

function makeFixture(options: FixtureOptions = {}): string {
  temporary = mkdtempSync(join(tmpdir(), "library-golden-"));
  const root = join(temporary, "library");
  const hasData = options.data !== false;
  if (hasData) {
    mkdirSync(join(root, "data/entries"), { recursive: true });
    if (options.git !== false) mkdirSync(join(root, "data/.git"), { recursive: true });
    if (options.tags !== false) {
      write(root, "data/tags.toml", 'setup = "Installing tools."\nauth = "Authentication."\ncaching = "Caching data."\n');
    }

    const fixtureEntries: Array<[string, string]> = [
      ["alpha-setup", entry("how-to", "Install Widget", {
        status: "approved",
        reviewed: "2025-09-14",
        systems: ["platform"],
        repositories: ["client-lib"],
        externals: ["identity-provider"],
        tags: ["setup", "auth"],
      }, sectionsByType["how-to"]).replace(
        "## Check\nContent for Check.",
        `## Check\n[Existing](fresh-reference.md) [Nested](subfolder/note.md)${options.errors ? " [Missing](missing-note.md)" : ""}`,
      )],
      ["cache-concept", entry("concept", "Understand Caching", { tags: ["caching"] }, sectionsByType.concept)],
      ["fresh-reference", entry("reference", "Fresh Reference", {
        status: "approved",
        reviewed: "2025-11-30",
      }, sectionsByType.reference)],
      ["old-spike", entry("spike", "Old Spike", { status: "archived" }, sectionsByType.spike)],
      ["replaced-spike", entry("spike", "Replaced Spike", {
        status: "archived",
        "replaced-by": "fresh-reference",
      }, sectionsByType.spike)],
      ["fix-troubleshooting", entry("troubleshooting", "Fix a Problem", {}, sectionsByType.troubleshooting)],
    ];
    for (const [id, content] of fixtureEntries) write(root, `data/entries/${id}.md`, content);
    write(root, "data/entries/subfolder/note.md", "A relative link target in a subfolder.\n");

    if (options.longEntry) {
      write(root, "data/entries/long-reference.md", `${entry("reference", "Long Reference", {}, sectionsByType.reference)}${"Extra line.\n".repeat(160)}`);
    }
    if (options.errors) {
      write(root, "data/tags.toml", "not valid TOML = [\n");
      write(root, "data/entries/broken-fields.md", "---\ntype: concept\ntype: reference\nstatus: paused\nextra: value\n---\n\n## Unknown\nText.\n");
      write(root, "data/entries/Bad_ID.md", entry("invalid", "Bad ID", {
        summary: "",
        tags: ["undefined"],
      }, []));
      write(root, "data/entries/notes.txt", "not a Markdown entry\n");
      write(root, "data/entries/missing-frontmatter.md", "# Missing frontmatter\n");
    }
  }
  if (!hasData && options.tags !== false) {
    write(root, "templates/tags.toml", 'setup = "Installing tools."\n');
  }
  return root;
}

function capture(root: string, args: string[]): GoldenResult {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (...values: unknown[]) => stdout.push(values.map(String).join(" "));
  console.error = (...values: unknown[]) => stderr.push(values.map(String).join(" "));
  try {
    const exitCode = main(args, root, new Date("2026-03-31T12:00:00.000Z"));
    return {
      exitCode,
      stdout: stdout.map((line) => line.replaceAll(root, "<ROOT>")),
      stderr: stderr.map((line) => line.replaceAll(root, "<ROOT>")),
    };
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
}

test("matches the recorded Library command output", () => {
  const actual: Record<string, GoldenResult> = {};
  for (const item of CASES) {
    for (const json of [false, true]) {
      const root = makeFixture(item.fixture);
      const args = json ? [...item.args, "--json"] : item.args;
      actual[`${item.name}:${json ? "json" : "text"}`] = capture(root, args);
    }
  }

  const expected = JSON.parse(readFileSync(GOLDEN_PATH, "utf8")) as Record<string, GoldenResult>;
  assert.deepEqual(actual, expected);
  assert.equal(JSON.stringify(expected).includes("library-golden-"), false);
});
