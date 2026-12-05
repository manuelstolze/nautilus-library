import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, test } from "node:test";
import { ShelfRegistryFile } from "../src/adapters/shelf-registry.ts";
import { main } from "../scripts/library.ts";

type GoldenResult = { exitCode: number; stdout: string[]; stderr: string[] };
type Case = { name: string; args: string[]; fixture?: FixtureOptions; stdin?: string };
type FixtureOptions = {
  noShelves?: boolean;
  missingPrivate?: boolean;
  notGitPrivate?: boolean;
  longEntry?: boolean;
  errors?: boolean;
  noStarterTags?: boolean;
  legacyData?: boolean;
  newTypes?: boolean;
  newTypeErrors?: boolean;
  metadata?: boolean;
  insideShelf?: boolean;
};

const GOLDEN_PATH = new URL("./golden/outputs.json", import.meta.url);
const NEW_ENTRY = "---\ntype: how-to\nsummary: Set up Node.\nstatus: draft\ntags: setup\n---\n\n# Set up Node\n\n## Goal\nNode runs.\n\n## Prerequisites\nNone.\n\n## Steps\nInstall it.\n\n## Check\nRun it.\n";
const RETYPED_BODY = "# Caching fails\n\n## Symptom\nStale data.\n\n## Cause\nNo expiry.\n\n## Fix\nSet an expiry.\n";
const MEETING_BODY = "# Caching sync\n\n## Topics\nExpiry.\n\n## Decisions\nExpire after a day.\n\n## Actions\nSet the expiry.\n";
const REFERENCE_BODY = "# Jane Doe facts\n\n## Facts\nLead.\n\n## Source\nChat.\n";
const CASES: Case[] = [
  { name: "find-all-shelves", args: ["find"] },
  { name: "find-text", args: ["find", "Widget"] },
  { name: "find-type", args: ["find", "--type", "how-to"] },
  { name: "find-shelf", args: ["find", "--shelf", "work"] },
  { name: "find-invalid-type", args: ["find", "--type", "unknown"] },
  { name: "find-unknown-shelf", args: ["find", "--shelf", "other"] },
  { name: "show-entry", args: ["show", "cache-concept"] },
  { name: "show-qualified-entry", args: ["show", "work/cache-concept"] },
  { name: "show-ambiguous-entry", args: ["show", "alpha-setup"] },
  { name: "show-unknown-entry", args: ["show", "missing-entry"] },
  { name: "show-unknown-section", args: ["show", "work/cache-concept", "--section", "Unknown"] },
  { name: "list-all", args: ["list"] },
  { name: "list-status", args: ["list", "--status", "approved"] },
  { name: "list-shelf", args: ["list", "--shelf", "private"] },
  { name: "list-stale-default", args: ["list", "--stale"] },
  { name: "list-stale-three-months", args: ["list", "--stale", "3"] },
  { name: "list-invalid-months", args: ["list", "--stale", "nope"] },
  { name: "list-created", args: ["list", "--status", "draft", "--sort", "created"], fixture: { metadata: true } },
  { name: "find-metadata", args: ["find", "Agent"], fixture: { metadata: true } },
  { name: "list-origin-agent", args: ["list", "--origin", "agent"], fixture: { metadata: true } },
  { name: "list-invalid-origin", args: ["list", "--origin", "owner"] },
  { name: "list-invalid-sort", args: ["list", "--sort", "id"] },
  { name: "check-ok", args: ["check"] },
  { name: "check-errors", args: ["check"], fixture: { errors: true } },
  { name: "check-warnings", args: ["check"], fixture: { longEntry: true } },
  { name: "check-no-shelves", args: ["check"], fixture: { noShelves: true } },
  { name: "check-legacy-data", args: ["check"], fixture: { noShelves: true, legacyData: true } },
  { name: "check-missing-shelf", args: ["check"], fixture: { missingPrivate: true } },
  { name: "check-unknown-shelf", args: ["check", "--shelf", "other"] },
  { name: "shelves-list", args: ["shelves"] },
  { name: "shelves-json", args: ["shelves", "--json"] },
  { name: "shelves-empty", args: ["shelves"], fixture: { noShelves: true } },
  { name: "shelves-inside-root", args: ["shelves"], fixture: { insideShelf: true } },
  { name: "init-from-scratch", args: ["init", "work", "$SHELVES/work"], fixture: { noShelves: true } },
  { name: "init-already-registered", args: ["init", "work", "$SHELVES/work"] },
  { name: "init-missing-starter-tags", args: ["init", "work", "$SHELVES/work"], fixture: { noShelves: true, noStarterTags: true } },
  { name: "usage-unknown-command", args: ["unknown"] },
  { name: "usage-missing-show-id", args: ["show"] },
  { name: "usage-init-missing-name", args: ["init"] },
  { name: "usage-unknown-option", args: ["find", "--unknown"] },
  { name: "add-entry", args: ["add", "how-to", "node-setup"], stdin: NEW_ENTRY },
  { name: "add-origin-agent", args: ["add", "how-to", "agent-note", "--origin", "agent"], stdin: NEW_ENTRY },
  { name: "add-invalid-origin", args: ["add", "how-to", "agent-note", "--origin", "owner"], stdin: NEW_ENTRY },
  { name: "add-duplicate", args: ["add", "how-to", "cache-concept"], stdin: NEW_ENTRY },
  { name: "add-empty-stdin", args: ["add", "how-to", "node-setup"], stdin: "" },
  { name: "edit-section", args: ["edit", "work/alpha-setup", "--section", "Goal"], stdin: "A new goal.\n" },
  { name: "edit-small-fix", args: ["edit", "work/alpha-setup", "--section", "Goal", "--small-fix"], stdin: "A fixed goal.\n" },
  { name: "edit-archived", args: ["edit", "old-spike", "--section", "Answer"], stdin: "New answer.\n" },
  { name: "edit-ambiguous", args: ["edit", "alpha-setup", "--section", "Goal"], stdin: "A new goal.\n" },
  { name: "retype-entry", args: ["retype", "cache-concept", "troubleshooting"], stdin: RETYPED_BODY },
  { name: "retype-unchanged", args: ["retype", "cache-concept", "concept"], stdin: RETYPED_BODY },
  { name: "approve-entry", args: ["approve", "fix-troubleshooting"] },
  { name: "approve-archived", args: ["approve", "old-spike"] },
  { name: "archive-entry", args: ["archive", "fix-troubleshooting", "--replaced-by", "fresh-reference"] },
  { name: "archive-foreign-replacement", args: ["archive", "fix-troubleshooting", "--replaced-by", "private/private-entry"] },
  { name: "tag-add", args: ["tag", "add", "billing", "Billing and invoices."] },
  { name: "tag-add-duplicate", args: ["tag", "add", "setup", "Again."] },
  { name: "usage-add-missing-id", args: ["add", "how-to"] },
  { name: "new-types-find-contact", args: ["find", "--contact", "jane-doe"], fixture: { newTypes: true } },
  { name: "new-types-find-contact-shelf", args: ["find", "--contact", "jane-doe", "--shelf", "private"], fixture: { newTypes: true } },
  { name: "new-types-find-type", args: ["find", "--type", "snippet"], fixture: { newTypes: true } },
  { name: "new-types-list", args: ["list", "--shelf", "work"], fixture: { newTypes: true } },
  { name: "new-types-list-stale", args: ["list", "--stale"], fixture: { newTypes: true } },
  { name: "new-types-show-meeting", args: ["show", "work/platform-sync"], fixture: { newTypes: true } },
  { name: "new-types-show-contact", args: ["show", "work/jane-doe"], fixture: { newTypes: true } },
  { name: "new-types-show-snippet-code", args: ["show", "list-ports", "--section", "Code"], fixture: { newTypes: true } },
  { name: "new-types-check", args: ["check"], fixture: { newTypes: true } },
  { name: "new-types-check-errors", args: ["check"], fixture: { newTypes: true, newTypeErrors: true } },
  { name: "new-types-retype-meeting", args: ["retype", "cache-concept", "meeting", "--date", "2026-03-30"], stdin: MEETING_BODY, fixture: { newTypes: true } },
  { name: "new-types-retype-named-contact", args: ["retype", "work/jane-doe", "reference"], stdin: REFERENCE_BODY, fixture: { newTypes: true } },
];

let temporary: string;
afterEach(() => {
  if (temporary) rmSync(temporary, { recursive: true, force: true });
});

const sectionsByType: Record<string, string[]> = {
  concept: ["What it is", "How it works", "Related"],
  "how-to": ["Goal", "Prerequisites", "Steps", "Check"],
  spike: ["Question", "Answer", "Evidence", "Limits"],
  reference: ["Facts", "Source"],
  troubleshooting: ["Symptom", "Cause", "Fix"],
  contact: ["Role", "Reach", "Ask about"],
  meeting: ["Topics", "Decisions", "Actions"],
  snippet: ["Purpose", "Code", "Notes"],
};
const CODE_FENCE = "## Code\n```bash\nss -tlnp\n```";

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

function write(root: string, path: string, content: string): void {
  const fullPath = join(root, path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content, "utf8");
}

function makeFixture(options: FixtureOptions = {}): { root: string; shelves: string; shelfPaths: string[] } {
  temporary = mkdtempSync(join(tmpdir(), "library-golden-"));
  const root = join(temporary, "library");
  const shelves = join(temporary, "shelves");
  const shelfPaths: string[] = [];
  if (!options.noStarterTags) write(root, "templates/tags.toml", 'setup = "Installing tools."\nauth = "Authentication."\ncaching = "Caching data."\n');
  if (options.legacyData) mkdirSync(join(root, "data"), { recursive: true });
  if (options.noShelves) return { root, shelves, shelfPaths };

  const workPath = join(shelves, "work");
  shelfPaths.push(workPath);
  mkdirSync(workPath, { recursive: true });
  execFileSync("git", ["init", "--quiet", workPath]);
  for (const [key, value] of [["user.name", "Test"], ["user.email", "test@example.invalid"], ["commit.gpgsign", "false"]]) {
    execFileSync("git", ["-C", workPath, "config", key, value]);
  }
  const registry = new ShelfRegistryFile(root);
  registry.register("work", workPath, true);
  write(shelves, "work/tags.toml", options.errors ? "not valid TOML = [\n" : 'setup = "Installing tools."\nauth = "Authentication."\ncaching = "Caching data."\n');
  const workEntries: Array<[string, string]> = [
    ["alpha-setup", entry("how-to", "Install Widget", {
      status: "approved", reviewed: "2025-09-14", systems: ["platform"], repositories: ["client-lib"],
      externals: ["identity-provider"], tags: ["setup", "auth"],
    }, sectionsByType["how-to"]).replace(
      "## Check\nContent for Check.",
      "## Check\n[Existing](fresh-reference.md) [Nested](subfolder/note.md)",
    )],
    ["cache-concept", entry("concept", "Understand Caching", { tags: ["caching"] }, sectionsByType.concept)],
    ["fresh-reference", entry("reference", "Fresh Reference", { status: "approved", reviewed: "2025-11-30" }, sectionsByType.reference)],
    ["old-spike", entry("spike", "Old Spike", { status: "archived" }, sectionsByType.spike)],
    ["replaced-spike", entry("spike", "Replaced Spike", { status: "archived", "replaced-by": "fresh-reference" }, sectionsByType.spike)],
    ["fix-troubleshooting", entry("troubleshooting", "Fix a Problem", {}, sectionsByType.troubleshooting)],
  ];
  if (options.newTypes) {
    workEntries.push(
      ["jane-doe", entry("contact", "Jane Doe", { status: "approved", reviewed: "2025-01-10" }, sectionsByType.contact)],
      ["platform-sync", entry("meeting", "Platform Sync", {
        status: "approved", reviewed: "2025-01-10", date: "2025-01-09", contacts: ["jane-doe"], attendees: ["Erika Muster"],
      }, sectionsByType.meeting)],
      ["list-ports", entry("snippet", "List Open Ports", { contacts: ["jane-doe"] }, sectionsByType.snippet)
        .replace("## Code\nContent for Code.", CODE_FENCE)],
      ["login-fails", entry("troubleshooting", "Login Fails", { contacts: ["jane-doe"] }, sectionsByType.troubleshooting)],
    );
  }
  if (options.metadata) {
    workEntries.push(
      ["agent-old", entry("reference", "Agent Old", { created: "2026-03-20", origin: "agent" }, sectionsByType.reference)],
      ["agent-new", entry("reference", "Agent New", { created: "2026-03-30", origin: "agent" }, sectionsByType.reference)],
      ["dated-draft", entry("reference", "Dated Draft", { created: "2026-03-25" }, sectionsByType.reference)],
    );
  }
  if (options.newTypeErrors) {
    workEntries.push(
      ["dated-how-to", entry("how-to", "Dated How-to", { date: "2026-11-16", attendees: ["Erika Muster"] }, sectionsByType["how-to"])],
      ["undated-meeting", entry("meeting", "Undated Meeting", {}, sectionsByType.meeting)],
      ["dotted-meeting", entry("meeting", "Dotted Meeting", { date: "16.11.2026" }, sectionsByType.meeting)],
      ["unfenced-snippet", entry("snippet", "Unfenced Snippet", {}, sectionsByType.snippet)],
      ["bad-contacts", entry("reference", "Bad Contacts", {
        contacts: ["Jane Doe", "nobody", "fresh-reference", "private-contact"],
      }, sectionsByType.reference)],
    );
  }
  for (const [id, content] of workEntries) write(shelves, `work/entries/${id}.md`, content);
  write(shelves, "work/entries/subfolder/note.md", "A relative link target in a subfolder.\n");
  if (options.longEntry) {
    write(shelves, "work/entries/long-reference.md", `${entry("reference", "Long Reference", {}, sectionsByType.reference)}${"Extra line.\n".repeat(160)}`);
  }
  if (options.errors) {
    write(shelves, "work/entries/broken-fields.md", "---\ntype: concept\ntype: reference\nstatus: paused\nextra: value\n---\n\n## Unknown\nText.\n");
    write(shelves, "work/entries/Bad_ID.md", entry("invalid", "Bad ID", { summary: "", tags: ["undefined"] }));
    write(shelves, "work/entries/notes.txt", "not a Markdown entry\n");
    write(shelves, "work/entries/missing-frontmatter.md", "# Missing frontmatter\n");
  }

  const privatePath = join(shelves, "private");
  shelfPaths.push(privatePath);
  registry.register("private", privatePath, false);
  if (!options.missingPrivate) {
    mkdirSync(privatePath, { recursive: true });
    if (!options.notGitPrivate) execFileSync("git", ["init", "--quiet", privatePath]);
    write(shelves, "private/tags.toml", 'private = "Private knowledge."\n');
    write(shelves, "private/entries/alpha-setup.md", entry("reference", "Private Install Widget", {}, sectionsByType.reference));
    write(shelves, "private/entries/private-entry.md", entry("reference", "Private Entry", {}, sectionsByType.reference));
    if (options.metadata) {
      write(shelves, "private/entries/agent-tie.md", entry("reference", "Agent Tie", {
        created: "2026-03-20", origin: "agent",
      }, sectionsByType.reference));
    }
    if (options.newTypes) {
      write(shelves, "private/entries/jane-doe.md", entry("contact", "Jane Doe", {}, sectionsByType.contact));
      write(shelves, "private/entries/private-contact.md", entry("contact", "Private Contact", {}, sectionsByType.contact));
      write(shelves, "private/entries/one-on-one.md", entry("meeting", "One-on-one", {
        date: "2026-03-02", contacts: ["jane-doe"],
      }, sectionsByType.meeting));
    }
  }
  if (options.insideShelf) {
    const insidePath = join(root, "local/inside");
    shelfPaths.push(insidePath);
    mkdirSync(insidePath, { recursive: true });
    execFileSync("git", ["init", "--quiet", insidePath]);
    registry.register("inside", insidePath, false);
    write(insidePath, "tags.toml", 'setup = "Installing tools."\n');
    write(insidePath, "entries/inside-note.md", entry("reference", "Inside Note", {}, sectionsByType.reference));
  }
  return { root, shelves, shelfPaths };
}

function capture(root: string, shelfPaths: string[], args: string[], stdin = ""): GoldenResult {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (...values: unknown[]) => stdout.push(values.map(String).join(" "));
  console.error = (...values: unknown[]) => stderr.push(values.map(String).join(" "));
  try {
    const exitCode = main(args, root, new Date("2026-03-31T12:00:00.000Z"), { readStdin: () => stdin });
    const output = [...stdout, ...stderr].join("\n");
    assert.equal(output.includes(root), false, `command output contains the Library root: ${output}`);
    for (const path of shelfPaths) assert.equal(output.includes(path), false, `command output contains a shelf path: ${output}`);
    return { exitCode, stdout, stderr };
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
}

test("matches command output without exposing Library or shelf paths", () => {
  const actual: Record<string, GoldenResult> = {};
  for (const item of CASES) {
    for (const json of [false, true]) {
      const { root, shelves, shelfPaths } = makeFixture(item.fixture);
      const given = item.args.map((arg) => arg.replace("$SHELVES", shelves));
      const args = json ? [...given, "--json"] : given;
      actual[`${item.name}:${json ? "json" : "text"}`] = capture(root, [shelves, ...shelfPaths], args, item.stdin);
    }
  }

  if (process.env.UPDATE_GOLDEN === "1") {
    writeFileSync(GOLDEN_PATH, `${JSON.stringify(actual, null, 2)}\n`);
    return;
  }
  const expected = JSON.parse(readFileSync(GOLDEN_PATH, "utf8")) as Record<string, GoldenResult>;
  assert.deepEqual(actual, expected);
  assert.equal(JSON.stringify(expected).includes("library-golden-"), false);
});
