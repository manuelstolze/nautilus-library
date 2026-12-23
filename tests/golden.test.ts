import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, test } from "node:test";
import { ShelfRegistryJson } from "../src/adapters/shelf-registry.ts";
import { configFolder, main } from "../scripts/library.ts";

Object.assign(process.env, {
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
});

type GoldenResult = { exitCode: number; stdout: string[]; stderr: string[] };
/** `showsPaths`: the text output may show shelf paths, as only `shelf list` does; its JSON output never. */
type Case = {
  name: string;
  args: string[];
  fixture?: FixtureOptions;
  stdin?: string;
  showsPaths?: boolean;
  jsonOnly?: boolean;
};
type FixtureOptions = {
  noShelves?: boolean;
  missingPrivate?: boolean;
  notGitPrivate?: boolean;
  longEntry?: boolean;
  errors?: boolean;
  noStarterTags?: boolean;
  newTypes?: boolean;
  newTypeErrors?: boolean;
  metadata?: boolean;
  insideShelf?: boolean;
  /** The private shelf has no remote, as after the migration from Library 1.x. */
  privateWithoutRemote?: boolean;
};

const GOLDEN_PATH = new URL("./golden/outputs.json", import.meta.url);
const NEW_ENTRY =
  "---\ntype: how-to\nsummary: Set up Node.\nstatus: draft\ntags: setup\n---\n\n# Set up Node\n\n## Goal\nNode runs.\n\n## Prerequisites\nNone.\n\n## Steps\nInstall it.\n\n## Check\nRun it.\n";
const RETYPED_BODY = "# Caching fails\n\n## Symptom\nStale data.\n\n## Cause\nNo expiry.\n\n## Fix\nSet an expiry.\n";
const MEETING_BODY =
  "# Caching sync\n\n## Topics\nExpiry.\n\n## Decisions\nExpire after a day.\n\n## Actions\nSet the expiry.\n";
const REFERENCE_BODY = "# Jane Doe facts\n\n## Facts\nLead.\n\n## Source\nChat.\n";
const CASES: Case[] = [
  { name: "describe", args: ["describe"], jsonOnly: true },
  { name: "find-all-shelves", args: ["find"] },
  { name: "find-text", args: ["find", "Widget"] },
  { name: "find-words", args: ["find", "widget install"] },
  { name: "find-words-across-fields", args: ["find", "summary alpha set"] },
  { name: "find-words-one-missing", args: ["find", "widget missing"] },
  { name: "find-blank-text", args: ["find", "   "] },
  { name: "find-status-archived", args: ["find", "--status", "archived"] },
  { name: "find-status-archived-all", args: ["find", "--status", "archived", "--all"] },
  { name: "find-status-archived-words", args: ["find", "spike replaced", "--status", "archived"] },
  { name: "find-status-draft", args: ["find", "--status", "draft"] },
  { name: "find-status-approved", args: ["find", "--status", "approved"] },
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
  { name: "check-missing-shelf", args: ["check"], fixture: { missingPrivate: true } },
  { name: "check-unknown-shelf", args: ["check", "--shelf", "other"] },
  { name: "shelf-list", args: ["shelf", "list"], showsPaths: true },
  { name: "shelf-list-empty", args: ["shelf", "list"], fixture: { noShelves: true }, showsPaths: true },
  { name: "shelf-list-inside-root", args: ["shelf", "list"], fixture: { insideShelf: true }, showsPaths: true },
  {
    name: "shelf-list-without-remote",
    args: ["shelf", "list"],
    fixture: { privateWithoutRemote: true },
    showsPaths: true,
  },
  {
    name: "shelf-create-from-scratch",
    args: ["shelf", "create", "work", "--path", "$SHELVES/work", "--remote", "$REMOTES/work.git"],
    fixture: { noShelves: true },
  },
  {
    name: "shelf-create-already-registered",
    args: ["shelf", "create", "work", "--path", "$SHELVES/work", "--remote", "$REMOTES/work.git"],
  },
  {
    name: "shelf-create-missing-starter-tags",
    args: ["shelf", "create", "work", "--path", "$SHELVES/work", "--remote", "$REMOTES/work.git"],
    fixture: { noShelves: true, noStarterTags: true },
  },
  { name: "shelf-clone", args: ["shelf", "clone", "copy", "--path", "$SHELVES/copy", "--remote", "$REMOTES/work.git"] },
  {
    name: "shelf-clone-not-empty",
    args: ["shelf", "clone", "copy", "--path", "$SHELVES", "--remote", "$REMOTES/work.git"],
  },
  {
    name: "shelf-remote",
    args: ["shelf", "remote", "private", "$REMOTES/private.git"],
    fixture: { privateWithoutRemote: true },
  },
  { name: "shelf-remote-unknown", args: ["shelf", "remote", "other", "$REMOTES/other.git"] },
  { name: "shelf-sync", args: ["shelf", "sync"], fixture: { privateWithoutRemote: true } },
  { name: "shelf-sync-one", args: ["shelf", "sync", "work"] },
  { name: "find-without-remote", args: ["find", "Install"], fixture: { privateWithoutRemote: true } },
  { name: "usage-unknown-command", args: ["unknown"] },
  { name: "usage-missing-show-id", args: ["show"] },
  { name: "usage-shelf-create-missing-name", args: ["shelf", "create"] },
  { name: "usage-shelf-create-missing-remote", args: ["shelf", "create", "work", "--path", "$SHELVES/work"] },
  { name: "usage-shelf-unknown", args: ["shelf", "move"] },
  { name: "usage-removed-init", args: ["init", "work", "$SHELVES/work"] },
  { name: "usage-removed-shelves", args: ["shelves"] },
  { name: "usage-unknown-option", args: ["find", "--unknown"] },
  { name: "add-entry", args: ["add", "how-to", "node-setup", "--shelf", "work"], stdin: NEW_ENTRY },
  { name: "add-without-shelf", args: ["add", "how-to", "node-setup"], stdin: NEW_ENTRY },
  {
    name: "add-origin-agent",
    args: ["add", "how-to", "agent-note", "--shelf", "work", "--origin", "agent"],
    stdin: NEW_ENTRY,
  },
  {
    name: "add-invalid-origin",
    args: ["add", "how-to", "agent-note", "--shelf", "work", "--origin", "owner"],
    stdin: NEW_ENTRY,
  },
  { name: "add-duplicate", args: ["add", "how-to", "cache-concept", "--shelf", "work"], stdin: NEW_ENTRY },
  { name: "add-empty-stdin", args: ["add", "how-to", "node-setup", "--shelf", "work"], stdin: "" },
  { name: "edit-section", args: ["edit", "work/alpha-setup", "--section", "Goal"], stdin: "A new goal.\n" },
  {
    name: "edit-small-fix",
    args: ["edit", "work/alpha-setup", "--section", "Goal", "--small-fix"],
    stdin: "A fixed goal.\n",
  },
  { name: "edit-archived", args: ["edit", "old-spike", "--section", "Answer"], stdin: "New answer.\n" },
  { name: "edit-ambiguous", args: ["edit", "alpha-setup", "--section", "Goal"], stdin: "A new goal.\n" },
  { name: "retype-entry", args: ["retype", "cache-concept", "troubleshooting"], stdin: RETYPED_BODY },
  { name: "retype-unchanged", args: ["retype", "cache-concept", "concept"], stdin: RETYPED_BODY },
  { name: "approve-entry", args: ["approve", "fix-troubleshooting"] },
  { name: "approve-archived", args: ["approve", "old-spike"] },
  { name: "archive-entry", args: ["archive", "fix-troubleshooting", "--replaced-by", "fresh-reference"] },
  {
    name: "archive-foreign-replacement",
    args: ["archive", "fix-troubleshooting", "--replaced-by", "private/private-entry"],
  },
  { name: "tag-add", args: ["tag", "add", "billing", "Billing and invoices.", "--shelf", "work"] },
  { name: "tag-add-without-shelf", args: ["tag", "add", "billing", "Billing and invoices."] },
  { name: "tag-add-duplicate", args: ["tag", "add", "setup", "Again.", "--shelf", "work"] },
  { name: "usage-add-missing-id", args: ["add", "how-to"] },
  { name: "new-types-find-contact", args: ["find", "--contact", "jane-doe"], fixture: { newTypes: true } },
  {
    name: "new-types-find-contact-shelf",
    args: ["find", "--contact", "jane-doe", "--shelf", "private"],
    fixture: { newTypes: true },
  },
  { name: "new-types-find-type", args: ["find", "--type", "snippet"], fixture: { newTypes: true } },
  { name: "new-types-list", args: ["list", "--shelf", "work"], fixture: { newTypes: true } },
  { name: "new-types-list-stale", args: ["list", "--stale"], fixture: { newTypes: true } },
  { name: "new-types-show-meeting", args: ["show", "work/platform-sync"], fixture: { newTypes: true } },
  { name: "new-types-show-contact", args: ["show", "work/jane-doe"], fixture: { newTypes: true } },
  {
    name: "new-types-show-snippet-code",
    args: ["show", "list-ports", "--section", "Code"],
    fixture: { newTypes: true },
  },
  { name: "new-types-check", args: ["check"], fixture: { newTypes: true } },
  { name: "new-types-check-errors", args: ["check"], fixture: { newTypes: true, newTypeErrors: true } },
  {
    name: "new-types-retype-meeting",
    args: ["retype", "cache-concept", "meeting", "--date", "2026-03-30"],
    stdin: MEETING_BODY,
    fixture: { newTypes: true },
  },
  {
    name: "new-types-retype-named-contact",
    args: ["retype", "work/jane-doe", "reference"],
    stdin: REFERENCE_BODY,
    fixture: { newTypes: true },
  },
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

function entry(
  type: string,
  title: string,
  fields: Record<string, string | string[]> = {},
  sections: string[] = [],
): string {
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

/** A bare repository that stands in for a shelf's remote. */
function bareRemote(name: string): string {
  const remote = join(temporary, "remotes", `${name}.git`);
  execFileSync("git", ["init", "--quiet", "--bare", remote]);
  return remote;
}

/** Registers a Git shelf and sets its remote as origin, or registers it without a remote. */
function registerShelf(registry: ShelfRegistryJson, name: string, path: string, withRemote = true): void {
  const remote = withRemote ? bareRemote(name) : null;
  if (remote !== null && existsSync(join(path, ".git")))
    execFileSync("git", ["-C", path, "remote", "add", "origin", remote]);
  assert.deepEqual(registry.register(name, path, remote), {});
}

function makeFixture(options: FixtureOptions = {}): {
  root: string;
  shelves: string;
  remotes: string;
  shelfPaths: string[];
} {
  temporary = realpathSync(mkdtempSync(join(tmpdir(), "library-golden-")));
  process.env.XDG_CONFIG_HOME = join(temporary, "config");
  const root = join(temporary, "library");
  const shelves = join(temporary, "shelves");
  const remotes = join(temporary, "remotes");
  mkdirSync(remotes);
  const shelfPaths: string[] = [];
  if (!options.noStarterTags)
    write(
      root,
      "templates/tags.toml",
      'setup = "Installing tools."\nauth = "Authentication."\ncaching = "Caching data."\n',
    );
  if (options.noShelves) {
    bareRemote("work");
    return { root, shelves, remotes, shelfPaths };
  }

  const workPath = join(shelves, "work");
  shelfPaths.push(workPath);
  mkdirSync(workPath, { recursive: true });
  execFileSync("git", ["init", "--quiet", workPath]);
  for (const [key, value] of [
    ["user.name", "Test"],
    ["user.email", "test@example.invalid"],
    ["commit.gpgsign", "false"],
  ]) {
    execFileSync("git", ["-C", workPath, "config", key, value]);
  }
  const registry = new ShelfRegistryJson(root, configFolder());
  registerShelf(registry, "work", workPath);
  write(
    shelves,
    "work/tags.toml",
    options.errors
      ? "not valid TOML = [\n"
      : 'setup = "Installing tools."\nauth = "Authentication."\ncaching = "Caching data."\n',
  );
  const workEntries: Array<[string, string]> = [
    [
      "alpha-setup",
      entry(
        "how-to",
        "Install Widget",
        {
          status: "approved",
          reviewed: "2025-09-14",
          systems: ["platform"],
          repositories: ["client-lib"],
          externals: ["identity-provider"],
          tags: ["setup", "auth"],
        },
        sectionsByType["how-to"],
      ).replace("## Check\nContent for Check.", "## Check\n[Existing](fresh-reference.md) [Nested](subfolder/note.md)"),
    ],
    ["cache-concept", entry("concept", "Understand Caching", { tags: ["caching"] }, sectionsByType.concept)],
    [
      "fresh-reference",
      entry("reference", "Fresh Reference", { status: "approved", reviewed: "2025-11-30" }, sectionsByType.reference),
    ],
    ["old-spike", entry("spike", "Old Spike", { status: "archived" }, sectionsByType.spike)],
    [
      "replaced-spike",
      entry("spike", "Replaced Spike", { status: "archived", "replaced-by": "fresh-reference" }, sectionsByType.spike),
    ],
    ["fix-troubleshooting", entry("troubleshooting", "Fix a Problem", {}, sectionsByType.troubleshooting)],
  ];
  if (options.newTypes) {
    workEntries.push(
      [
        "jane-doe",
        entry("contact", "Jane Doe", { status: "approved", reviewed: "2025-01-10" }, sectionsByType.contact),
      ],
      [
        "platform-sync",
        entry(
          "meeting",
          "Platform Sync",
          {
            status: "approved",
            reviewed: "2025-01-10",
            date: "2025-01-09",
            contacts: ["jane-doe"],
            attendees: ["Erika Muster"],
          },
          sectionsByType.meeting,
        ),
      ],
      [
        "list-ports",
        entry("snippet", "List Open Ports", { contacts: ["jane-doe"] }, sectionsByType.snippet).replace(
          "## Code\nContent for Code.",
          CODE_FENCE,
        ),
      ],
      [
        "login-fails",
        entry("troubleshooting", "Login Fails", { contacts: ["jane-doe"] }, sectionsByType.troubleshooting),
      ],
    );
  }
  if (options.metadata) {
    workEntries.push(
      [
        "agent-old",
        entry("reference", "Agent Old", { created: "2026-03-20", origin: "agent" }, sectionsByType.reference),
      ],
      [
        "agent-new",
        entry("reference", "Agent New", { created: "2026-03-30", origin: "agent" }, sectionsByType.reference),
      ],
      ["dated-draft", entry("reference", "Dated Draft", { created: "2026-03-25" }, sectionsByType.reference)],
    );
  }
  if (options.newTypeErrors) {
    workEntries.push(
      [
        "dated-how-to",
        entry("how-to", "Dated How-to", { date: "2026-11-16", attendees: ["Erika Muster"] }, sectionsByType["how-to"]),
      ],
      ["undated-meeting", entry("meeting", "Undated Meeting", {}, sectionsByType.meeting)],
      ["dotted-meeting", entry("meeting", "Dotted Meeting", { date: "16.11.2026" }, sectionsByType.meeting)],
      ["unfenced-snippet", entry("snippet", "Unfenced Snippet", {}, sectionsByType.snippet)],
      [
        "bad-contacts",
        entry(
          "reference",
          "Bad Contacts",
          {
            contacts: ["Jane Doe", "nobody", "fresh-reference", "private-contact"],
          },
          sectionsByType.reference,
        ),
      ],
    );
  }
  for (const [id, content] of workEntries) write(shelves, `work/entries/${id}.md`, content);
  write(shelves, "work/entries/subfolder/note.md", "A relative link target in a subfolder.\n");
  if (options.longEntry) {
    write(
      shelves,
      "work/entries/long-reference.md",
      `${entry("reference", "Long Reference", {}, sectionsByType.reference)}${"Extra line.\n".repeat(160)}`,
    );
  }
  if (options.errors) {
    write(
      shelves,
      "work/entries/broken-fields.md",
      "---\ntype: concept\ntype: reference\nstatus: paused\nextra: value\n---\n\n## Unknown\nText.\n",
    );
    write(shelves, "work/entries/Bad_ID.md", entry("invalid", "Bad ID", { summary: "", tags: ["undefined"] }));
    write(shelves, "work/entries/notes.txt", "not a Markdown entry\n");
    write(shelves, "work/entries/missing-frontmatter.md", "# Missing frontmatter\n");
  }

  const privatePath = join(shelves, "private");
  shelfPaths.push(privatePath);
  if (!options.missingPrivate) {
    mkdirSync(privatePath, { recursive: true });
    if (!options.notGitPrivate) execFileSync("git", ["init", "--quiet", privatePath]);
    write(shelves, "private/tags.toml", 'private = "Private knowledge."\n');
    write(
      shelves,
      "private/entries/alpha-setup.md",
      entry("reference", "Private Install Widget", {}, sectionsByType.reference),
    );
    write(
      shelves,
      "private/entries/private-entry.md",
      entry("reference", "Private Entry", {}, sectionsByType.reference),
    );
    if (options.metadata) {
      write(
        shelves,
        "private/entries/agent-tie.md",
        entry(
          "reference",
          "Agent Tie",
          {
            created: "2026-03-20",
            origin: "agent",
          },
          sectionsByType.reference,
        ),
      );
    }
    if (options.newTypes) {
      write(shelves, "private/entries/jane-doe.md", entry("contact", "Jane Doe", {}, sectionsByType.contact));
      write(
        shelves,
        "private/entries/private-contact.md",
        entry("contact", "Private Contact", {}, sectionsByType.contact),
      );
      write(
        shelves,
        "private/entries/one-on-one.md",
        entry(
          "meeting",
          "One-on-one",
          {
            date: "2026-03-02",
            contacts: ["jane-doe"],
          },
          sectionsByType.meeting,
        ),
      );
    }
  }
  registerShelf(registry, "private", privatePath, !options.privateWithoutRemote);
  if (options.insideShelf) {
    const insidePath = join(root, "local/inside");
    shelfPaths.push(insidePath);
    mkdirSync(insidePath, { recursive: true });
    execFileSync("git", ["init", "--quiet", insidePath]);
    registerShelf(registry, "inside", insidePath);
    write(insidePath, "tags.toml", 'setup = "Installing tools."\n');
    write(insidePath, "entries/inside-note.md", entry("reference", "Inside Note", {}, sectionsByType.reference));
  }
  return { root, shelves, remotes, shelfPaths };
}

/**
 * Runs a command and checks that its output names no Library or shelf path. Only the text
 * output of a case with `showsPaths` may show them, and they become `<tmp>` in the result.
 */
function capture(root: string, shelfPaths: string[], args: string[], stdin = "", showsPaths = false): GoldenResult {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (...values: unknown[]) => stdout.push(values.map(String).join(" "));
  console.error = (...values: unknown[]) => stderr.push(values.map(String).join(" "));
  try {
    const exitCode = main(args, root, new Date("2026-03-31T12:00:00.000Z"), { readStdin: () => stdin });
    if (showsPaths) {
      const masked = (lines: string[]) => lines.map((line) => line.replaceAll(temporary, "<tmp>"));
      return { exitCode, stdout: masked(stdout), stderr: masked(stderr) };
    }
    const output = [...stdout, ...stderr].join("\n");
    assert.equal(output.includes(root), false, `command output contains the Library root: ${output}`);
    for (const path of shelfPaths)
      assert.equal(output.includes(path), false, `command output contains a shelf path: ${output}`);
    return { exitCode, stdout, stderr };
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
}

test("matches command output without exposing Library or shelf paths", () => {
  const actual: Record<string, GoldenResult> = {};
  for (const item of CASES) {
    for (const json of item.jsonOnly ? [true] : [false, true]) {
      const { root, shelves, remotes, shelfPaths } = makeFixture(item.fixture);
      const given = item.args.map((arg) => arg.replace("$SHELVES", shelves).replace("$REMOTES", remotes));
      const args = json ? [...given, "--json"] : given;
      const output = capture(root, [shelves, ...shelfPaths], args, item.stdin, item.showsPaths && !json);
      if (item.name === "describe") {
        // Keep this golden output stable across the required version bump.
        const description = JSON.parse(output.stdout[0]) as { version: string };
        description.version = "<version>";
        output.stdout = [JSON.stringify(description, null, 2)];
      }
      actual[`${item.name}:${json ? "json" : "text"}`] = output;
    }
  }

  if (process.env.UPDATE_GOLDEN === "1") {
    writeFileSync(GOLDEN_PATH, `${JSON.stringify(actual, null, 2)}\n`);
    return;
  }
  const expected = JSON.parse(readFileSync(GOLDEN_PATH, "utf8")) as Record<string, GoldenResult>;
  assert.deepEqual(actual, expected);
  assert.equal(JSON.stringify(expected).includes("library-golden-"), false);
  for (const [name, result] of Object.entries(actual)) {
    if (!name.startsWith("shelf-list")) continue;
    if (name.endsWith(":json")) assert.equal(result.stdout.join("\n").includes('"path"'), false, name);
    else if (result.stdout.length)
      assert.ok(
        result.stdout.every((line) => line.includes(" · <tmp>/")),
        name,
      );
  }
});
