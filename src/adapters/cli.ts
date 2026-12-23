import {
  ENTRY_STATUSES,
  ENTRY_TYPES,
  ID_PATTERN,
  type Entry,
  type EntryStatus,
  type EntryType,
  compactEntry,
  summaryOf,
} from "../domain/entry.ts";
import { ERROR_CATEGORIES, ERROR_CODES, LibraryError, exitCodeOf, type ErrorCode } from "../domain/errors.ts";
import type { CheckCommandResult } from "../commands/check.ts";
import type { FindResult } from "../commands/find.ts";
import type { ListResult } from "../commands/list.ts";
import type { ShelfListResult } from "../commands/shelf-list.ts";
import type { ShelfResult } from "../commands/shelf-result.ts";
import type { ShelfSyncResult } from "../commands/shelf-sync.ts";
import type { ShowResult } from "../commands/show.ts";
import type { WriteResult } from "../commands/write.ts";

export type ShelfCommand = "shelf list" | "shelf create" | "shelf clone" | "shelf sync" | "shelf remote";
export type Command =
  | "find"
  | "show"
  | "list"
  | "check"
  | ShelfCommand
  | "add"
  | "edit"
  | "retype"
  | "approve"
  | "archive"
  | "tag"
  | "describe";
export type Options = {
  command: Command;
  json: boolean;
  all: boolean;
  stale: boolean;
  months: number;
  text?: string | undefined;
  id?: string | undefined;
  section?: string | undefined;
  type?: string | undefined;
  system?: string | undefined;
  repo?: string | undefined;
  external?: string | undefined;
  tag?: string | undefined;
  status?: string | undefined;
  contact?: string | undefined;
  date?: string | undefined;
  shelf?: string | undefined;
  name?: string | undefined;
  path?: string | undefined;
  remote?: string | undefined;
  smallFix: boolean;
  replacedBy?: string | undefined;
  meaning?: string | undefined;
  origin?: "agent" | undefined;
  sort?: "created" | undefined;
};

/**
 * Whether the arguments ask for help, for the version, or for JSON output. `--json` may stand
 * anywhere; `--help` and `-h` only first, so that they stay usable as values, such as a tag's meaning.
 */
export type Invocation = { json: boolean; help: boolean; version: boolean };

export function readInvocation(argv: string[]): Invocation {
  const args = argv.filter((argument) => argument !== "--json");
  return {
    json: argv.includes("--json"),
    help: args.length === 0 || args[0] === "--help" || args[0] === "-h",
    version: args.length === 1 && args[0] === "--version",
  };
}

/** A JSON Schema, as `describe` prints it. */
export type JsonSchema = { [key: string]: unknown };

/** The arguments of one command, split as the option schema of its table entry allows. */
type Scanned = { positional: string[]; values: Map<string, string>; flags: Set<string>; months?: number };

/**
 * One command of the Library. The parser, the help text, and `describe` read
 * this table, so a command exists in all three or in none.
 */
export type CommandSpec = {
  name: Command;
  /** The help line after the command name. */
  usage: string;
  summary: string;
  /** The positional arguments as a JSON Schema array. */
  arguments: JsonSchema;
  /**
   * The options as a JSON Schema object. A string option takes a value, a
   * boolean one takes none, and an integer one takes an optional number.
   */
  options: JsonSchema;
  /** The fields of the `--json` output. */
  output: { type: "object" | "array"; fields: Record<string, string> };
  errors: ErrorCode[];
  parse(scanned: Scanned, options: Options): void;
};

const ID_SCHEMA: JsonSchema = {
  type: "string",
  title: "id",
  description: "an entry ID, or <shelf>/<id> when more than one shelf has it",
};
const TYPE_SCHEMA: JsonSchema = { type: "string", title: "type", enum: [...ENTRY_TYPES] };
const STATUS_SCHEMA: JsonSchema = {
  type: "string",
  description: "only entries with this status",
  enum: [...ENTRY_STATUSES],
};
const SHELF_OPTION: JsonSchema = { type: "string", description: "only this shelf" };
const WRITE_SHELF_OPTION: JsonSchema = {
  type: "string",
  description: "the entry's shelf; needed only when more than one shelf has the ID",
};
const NEW_SHELF_OPTION: JsonSchema = { type: "string", description: "the shelf to write to; required" };
const SHELF_NAME_SCHEMA: JsonSchema = {
  type: "string",
  title: "name",
  description: "the shelf name, lowercase kebab-case",
};
const SHELF_PATH_OPTION: JsonSchema = {
  type: "string",
  description:
    "the shelf folder, outside the Library root; a relative path resolves against the current directory; required",
};
const SHELF_REMOTE_OPTION: JsonSchema = {
  type: "string",
  description: "the URL of the shelf's Git remote, which should be private; required",
};
const SHELF_RESULT_FIELDS = { shelf: "the shelf name", created: "what the command created, never a path" };

/** Positional arguments: fixed items, then optional ones. */
function positionalSchema(required: JsonSchema[], optional: JsonSchema[] = []): JsonSchema {
  const items = [...required, ...optional];
  return { type: "array", prefixItems: items, items: false, minItems: required.length, maxItems: items.length };
}

/** Options given as `--name value` or as `--name` alone; `required` lists those a command cannot run without. */
function optionsSchema(properties: Record<string, JsonSchema> = {}, required: string[] = []): JsonSchema {
  return { type: "object", properties, required, additionalProperties: false };
}

const text = (description: string): JsonSchema => ({ type: "string", description });
const flag = (description: string): JsonSchema => ({ type: "boolean", description });

const ENTRY_LIST_FIELDS = {
  entries:
    "the matching entries, each with id, shelf, type, status, summary, title, created, and origin; created and origin are null when the entry has none",
};
const WRITE_FIELDS = {
  shelf: "the shelf that was written",
  id: "the entry ID, or the tag name",
  status: "the entry's status after the command, or added for a tag",
};
const READ_ERRORS: ErrorCode[] = ["usage", "shelf-not-found", "external"];
const ENTRY_ERRORS: ErrorCode[] = ["usage", "ambiguous-entry", "entry-not-found", "shelf-not-found"];
const WRITE_ERRORS: ErrorCode[] = ["refused", "invalid-entry", "external", "not-committed"];

/** Splits arguments into positionals, `--name value` options, and flags, as the command's option schema allows. */
function scan(spec: CommandSpec, args: string[]): Scanned {
  const properties = spec.options.properties as Record<string, JsonSchema>;
  const scanned: Scanned = { positional: [], values: new Map(), flags: new Set() };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (!argument.startsWith("--")) {
      scanned.positional.push(argument);
      continue;
    }
    const name = argument.slice(2);
    const property = Object.hasOwn(properties, name) ? properties[name] : undefined;
    if (property === undefined) throw new LibraryError("usage", `unknown option for ${spec.name}: ${argument}`);
    if (property.type === "boolean") {
      scanned.flags.add(name);
    } else if (property.type === "integer") {
      scanned.flags.add(name);
      const next = args[index + 1];
      if (next && !next.startsWith("--")) {
        if (!/^\d+$/.test(next)) throw new LibraryError("usage", `${argument} months must be a non-negative integer`);
        scanned.months = Number(next);
        index += 1;
      }
    } else {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) throw new LibraryError("usage", `${argument} requires a value`);
      scanned.values.set(name, value);
      index += 1;
    }
  }
  return scanned;
}

/** The error for a command that got the wrong arguments: its usage line. */
function usageError(name: Command): LibraryError {
  const spec = COMMANDS.find((command) => command.name === name)!;
  return new LibraryError("usage", `usage: library ${name} ${spec.usage}`);
}

function checkEntryType(value: string, message: string): void {
  if (!ENTRY_TYPES.has(value as EntryType)) throw new LibraryError("usage", message);
}

function parseStatus(value: string | undefined): string | undefined {
  if (value && !ENTRY_STATUSES.has(value as EntryStatus)) throw new LibraryError("usage", "invalid status filter");
  return value;
}

function parseOrigin(value: string | undefined, message: string): "agent" | undefined {
  if (value !== undefined && value !== "agent") throw new LibraryError("usage", message);
  return value;
}

/** A write command that takes only `<id|shelf/id>`; its own options are read by its parse hook. */
function entryCommand(scanned: Scanned, options: Options): void {
  if (scanned.positional.length !== 1) throw usageError(options.command);
  options.id = scanned.positional[0];
}

/** `shelf create` and `shelf clone`: a name and the required `--path` and `--remote`. */
function newShelfCommand(scanned: Scanned, options: Options): void {
  if (scanned.positional.length !== 1) throw usageError(options.command);
  options.name = scanned.positional[0];
  options.path = scanned.values.get("path");
  options.remote = scanned.values.get("remote");
  if (options.path === undefined || options.remote === undefined) throw usageError(options.command);
}

/** A write that adds to a shelf: it must name the shelf, as there is no default shelf. */
function requireShelf(scanned: Scanned, options: Options): void {
  if (scanned.values.get("shelf") === undefined) {
    const command = options.command === "tag" ? "tag add" : options.command;
    throw new LibraryError("usage", `${command} requires --shelf <name>; there is no default shelf`);
  }
}

/** A command that takes no positional arguments. */
function noArguments(scanned: Scanned, options: Options): void {
  if (scanned.positional.length) throw new LibraryError("usage", `${options.command} accepts no positional arguments`);
}

export const COMMANDS: CommandSpec[] = [
  {
    name: "find",
    usage:
      "[<text>] [--type <type>] [--system <id>] [--repo <id>] [--external <id>] [--tag <tag>] [--status <status>] [--contact <id>] [--all] [--shelf <name>]",
    summary:
      "Finds entries by every word of the text and by fields on all shelves; archived entries only with --all or --status archived.",
    arguments: positionalSchema(
      [],
      [{ ...text("words that must all occur in the ID, title, or summary, in any order"), title: "text" }],
    ),
    options: optionsSchema({
      type: { ...TYPE_SCHEMA, description: "only entries of this type" },
      system: text("only entries about this system ID"),
      repo: text("only entries about this repository ID"),
      external: text("only entries about this external ID"),
      tag: text("only entries with this tag"),
      status: { ...STATUS_SCHEMA, description: "only entries with this status; archived includes archived entries" },
      contact: text("only entries that name this contact entry"),
      all: flag("include archived entries, which --status archived includes on its own"),
      shelf: SHELF_OPTION,
    }),
    output: { type: "object", fields: ENTRY_LIST_FIELDS },
    errors: READ_ERRORS,
    parse: (scanned, options) => {
      if (scanned.positional.length > 1) throw new LibraryError("usage", "find accepts at most one text value");
      options.text = scanned.positional[0];
      options.all = scanned.flags.has("all");
      options.type = scanned.values.get("type");
      options.system = scanned.values.get("system");
      options.repo = scanned.values.get("repo");
      options.external = scanned.values.get("external");
      options.tag = scanned.values.get("tag");
      options.contact = scanned.values.get("contact");
      if (options.type) checkEntryType(options.type, "invalid type filter");
      options.status = parseStatus(scanned.values.get("status"));
    },
  },
  {
    name: "show",
    usage: "<id|shelf/id> [--section <name>] [--shelf <name>]",
    summary: "Shows an entry, or one of its sections, with its frontmatter.",
    arguments: positionalSchema([ID_SCHEMA]),
    options: optionsSchema({ section: text("show only this section"), shelf: SHELF_OPTION }),
    output: {
      type: "object",
      fields: {
        id: "the entry ID",
        shelf: "the entry's shelf",
        frontmatter: "the frontmatter fields",
        title: "the entry title",
        content: "the body, or the section's content",
        section: "with --section: the section name",
      },
    },
    errors: [...ENTRY_ERRORS, "not-found", "external"],
    parse: (scanned, options) => {
      if (scanned.positional.length !== 1) throw new LibraryError("usage", "show requires one entry ID");
      options.id = scanned.positional[0];
      options.section = scanned.values.get("section");
    },
  },
  {
    name: "list",
    usage: "[--status <status>] [--stale [<months>]] [--origin agent] [--sort created] [--shelf <name>]",
    summary: "Lists entries on all shelves by status, review age, or origin.",
    arguments: positionalSchema([]),
    options: optionsSchema({
      status: STATUS_SCHEMA,
      stale: {
        type: "integer",
        minimum: 0,
        default: 6,
        description: "only approved entries not reviewed for this many months",
      },
      origin: { type: "string", description: "only drafts that an agent wrote unasked", enum: ["agent"] },
      sort: { type: "string", description: "sort by creation date instead of ID", enum: ["created"] },
      shelf: SHELF_OPTION,
    }),
    output: { type: "object", fields: ENTRY_LIST_FIELDS },
    errors: READ_ERRORS,
    parse: (scanned, options) => {
      if (scanned.positional.length) throw new LibraryError("usage", "list accepts no positional arguments");
      options.stale = scanned.flags.has("stale");
      if (scanned.months !== undefined) options.months = scanned.months;
      options.status = parseStatus(scanned.values.get("status"));
      options.origin = parseOrigin(scanned.values.get("origin"), "invalid origin filter");
      const sort = scanned.values.get("sort");
      if (sort !== undefined && sort !== "created") throw new LibraryError("usage", "invalid sort value");
      options.sort = sort;
    },
  },
  {
    name: "check",
    usage: "[--shelf <name>]",
    summary: "Validates the entries and tags on each shelf; with errors it prints its report and exits with 3.",
    arguments: positionalSchema([]),
    options: optionsSchema({ shelf: SHELF_OPTION }),
    output: {
      type: "object",
      fields: { ok: "whether the shelves are valid", errors: "the errors", warnings: "the warnings" },
    },
    errors: READ_ERRORS,
    parse: noArguments,
  },
  {
    name: "shelf list",
    usage: "",
    summary:
      "Lists the registered shelves with entry count, status, whether each has a remote, and whether each lies inside the Library root. The text output also shows each shelf's path; the JSON output never does.",
    arguments: positionalSchema([]),
    options: optionsSchema(),
    output: {
      type: "object",
      fields: {
        shelves:
          "each shelf's name, entries (the entry count), status, has_remote, and inside_library_root, whether its path is the Library root or lies inside it; never a path",
      },
    },
    errors: ["usage", "external"],
    parse: noArguments,
  },
  {
    name: "shelf create",
    usage: "<name> --path <path> --remote <url>",
    summary:
      "Creates a shelf as its own Git repository, or takes an existing one, registers it with its remote, sets that remote as origin, and pushes.",
    arguments: positionalSchema([SHELF_NAME_SCHEMA]),
    options: optionsSchema({ path: SHELF_PATH_OPTION, remote: SHELF_REMOTE_OPTION }, ["path", "remote"]),
    output: { type: "object", fields: SHELF_RESULT_FIELDS },
    errors: ["usage", "refused", "external"],
    parse: newShelfCommand,
  },
  {
    name: "shelf clone",
    usage: "<name> --path <path> --remote <url>",
    summary: "Clones a shelf's remote into a new or empty folder and registers the shelf.",
    arguments: positionalSchema([SHELF_NAME_SCHEMA]),
    options: optionsSchema({ path: SHELF_PATH_OPTION, remote: SHELF_REMOTE_OPTION }, ["path", "remote"]),
    output: { type: "object", fields: SHELF_RESULT_FIELDS },
    errors: ["usage", "refused", "external"],
    parse: newShelfCommand,
  },
  {
    name: "shelf sync",
    usage: "[<name>]",
    summary:
      "Syncs one shelf, or every shelf with a remote: fast-forwards from the remote, then pushes. It never merges or pushes with force; a failure only warns.",
    arguments: positionalSchema([], [SHELF_NAME_SCHEMA]),
    options: optionsSchema(),
    output: { type: "object", fields: { shelves: "each synced shelf's name and synced, whether its sync succeeded" } },
    errors: ["usage", "shelf-not-found", "external"],
    parse: (scanned, options) => {
      if (scanned.positional.length > 1) throw usageError(options.command);
      options.name = scanned.positional[0];
    },
  },
  {
    name: "shelf remote",
    usage: "<name> <url>",
    summary: "Records or replaces a registered shelf's remote and sets it as the shelf repository's origin.",
    arguments: positionalSchema([
      SHELF_NAME_SCHEMA,
      { ...text("the URL of the shelf's Git remote, which should be private"), title: "url" },
    ]),
    options: optionsSchema(),
    output: { type: "object", fields: { shelf: "the shelf name" } },
    errors: ["usage", "shelf-not-found", "external"],
    parse: (scanned, options) => {
      if (scanned.positional.length !== 2) throw usageError(options.command);
      [options.name, options.remote] = scanned.positional;
    },
  },
  {
    name: "add",
    usage: "<type> <id> --shelf <name> [--origin agent] < entry.md",
    summary: "Drafts a new entry from standard input on the named shelf, and commits it.",
    arguments: positionalSchema([
      TYPE_SCHEMA,
      { type: "string", title: "id", description: "the new entry ID", pattern: ID_PATTERN.source },
    ]),
    options: optionsSchema(
      {
        shelf: NEW_SHELF_OPTION,
        origin: { type: "string", description: "mark a draft that an agent wrote unasked", enum: ["agent"] },
      },
      ["shelf"],
    ),
    output: { type: "object", fields: WRITE_FIELDS },
    errors: ["usage", "shelf-not-found", ...WRITE_ERRORS],
    parse: (scanned, options) => {
      if (scanned.positional.length !== 2) throw usageError("add");
      requireShelf(scanned, options);
      [options.type, options.id] = scanned.positional;
      checkEntryType(options.type, "invalid type");
      options.origin = parseOrigin(scanned.values.get("origin"), "invalid origin");
    },
  },
  {
    name: "edit",
    usage: "<id|shelf/id> [--section <name>] [--small-fix] [--shelf <name>] < content.md",
    summary: "Replaces an entry, or one section, from standard input, and commits it.",
    arguments: positionalSchema([ID_SCHEMA]),
    options: optionsSchema({
      section: text("replace only this section"),
      "small-fix": flag("a small fix that keeps an approved entry approved"),
      shelf: WRITE_SHELF_OPTION,
    }),
    output: { type: "object", fields: WRITE_FIELDS },
    errors: [...ENTRY_ERRORS, ...WRITE_ERRORS],
    parse: (scanned, options) => {
      entryCommand(scanned, options);
      options.section = scanned.values.get("section");
      options.smallFix = scanned.flags.has("small-fix");
    },
  },
  {
    name: "retype",
    usage: "<id|shelf/id> <type> [--date <YYYY-MM-DD>] [--shelf <name>] < body.md",
    summary: "Gives an entry a new type with a new title and sections from standard input, as a draft.",
    arguments: positionalSchema([ID_SCHEMA, TYPE_SCHEMA]),
    options: optionsSchema({
      date: text("the meeting date, YYYY-MM-DD, for the meeting type"),
      shelf: WRITE_SHELF_OPTION,
    }),
    output: { type: "object", fields: WRITE_FIELDS },
    errors: [...ENTRY_ERRORS, ...WRITE_ERRORS],
    parse: (scanned, options) => {
      if (scanned.positional.length !== 2) throw usageError("retype");
      [options.id, options.type] = scanned.positional;
      options.date = scanned.values.get("date");
      checkEntryType(options.type, "invalid type");
    },
  },
  {
    name: "approve",
    usage: "<id|shelf/id> [--shelf <name>]",
    summary: "Records the owner's approval of an entry with today as its review date.",
    arguments: positionalSchema([ID_SCHEMA]),
    options: optionsSchema({ shelf: WRITE_SHELF_OPTION }),
    output: { type: "object", fields: WRITE_FIELDS },
    errors: [...ENTRY_ERRORS, ...WRITE_ERRORS],
    parse: entryCommand,
  },
  {
    name: "archive",
    usage: "<id|shelf/id> [--replaced-by <id>] [--shelf <name>]",
    summary: "Archives an entry, optionally naming its replacement on the same shelf.",
    arguments: positionalSchema([ID_SCHEMA]),
    options: optionsSchema({
      "replaced-by": text("the entry on the same shelf that replaces it"),
      shelf: WRITE_SHELF_OPTION,
    }),
    output: { type: "object", fields: WRITE_FIELDS },
    errors: [...ENTRY_ERRORS, ...WRITE_ERRORS],
    parse: (scanned, options) => {
      entryCommand(scanned, options);
      options.replacedBy = scanned.values.get("replaced-by");
    },
  },
  {
    name: "tag",
    usage: "add <name> <meaning> --shelf <name>",
    summary: "Adds a topic tag to the named shelf's tags.toml, and commits it.",
    arguments: positionalSchema([
      { type: "string", title: "action", enum: ["add"] },
      { ...text("the tag name, lowercase kebab-case"), title: "name" },
      { ...text("what the tag means"), title: "meaning" },
    ]),
    options: optionsSchema({ shelf: NEW_SHELF_OPTION }, ["shelf"]),
    output: { type: "object", fields: WRITE_FIELDS },
    errors: ["usage", "shelf-not-found", "refused", "external", "not-committed"],
    parse: (scanned, options) => {
      if (scanned.positional.length !== 3 || scanned.positional[0] !== "add") throw usageError("tag");
      requireShelf(scanned, options);
      [, options.name, options.meaning] = scanned.positional;
    },
  },
  {
    name: "describe",
    usage: "",
    summary: "Describes the module, its error codes, and its commands; use --json.",
    arguments: positionalSchema([]),
    options: optionsSchema(),
    output: {
      type: "object",
      fields: {
        module: "the module name",
        version: "the module version",
        requires: "Nautilus modules this module checks at runtime and their accepted npm semver ranges",
        errors: "every error code with its category, exit code, and meaning",
        commands: "every command with its summary, arguments, options, output fields, and error codes",
      },
    },
    errors: ["usage"],
    parse: noArguments,
  },
];

/** A command's help line: its name and its usage. */
function usageLine({ name, usage }: { name: string; usage: string }): string {
  return usage === "" ? name : `${name} ${usage}`;
}

export function helpText(): string {
  const lines = COMMANDS.map((command) => `  ${usageLine(command)}`);
  return ["Usage: library [--json] <command>", "       library --version [--json]", "Commands:", ...lines].join("\n");
}

/** Parses a command and its arguments. `--json` may stand anywhere. Throws a usage error for invalid input. */
export function parseArgs(argv: string[]): Options {
  const [first, ...afterFirst] = argv.filter((argument) => argument !== "--json");
  const grouped = first === "shelf";
  const commandValue = grouped ? `shelf ${afterFirst[0] ?? ""}` : first;
  const rest = grouped ? afterFirst.slice(1) : afterFirst;
  const spec = COMMANDS.find(({ name }) => name === commandValue);
  if (spec === undefined) {
    const names = grouped
      ? COMMANDS.filter(({ name }) => name.startsWith("shelf ")).map(({ name }) => name.slice("shelf ".length))
      : [...new Set(COMMANDS.map(({ name }) => name.split(" ")[0]))];
    const usage = grouped
      ? `usage: library shelf <${names.join("|")}> [arguments] [--json]`
      : `usage: library <${names.join("|")}> [arguments] [--json]`;
    throw new LibraryError("usage", usage);
  }
  const options: Options = {
    command: spec.name,
    json: argv.includes("--json"),
    all: false,
    stale: false,
    months: 6,
    smallFix: false,
  };
  const scanned = scan(spec, rest);
  options.shelf = scanned.values.get("shelf");
  spec.parse(scanned, options);
  return options;
}

/** The module's name and version, which the composition root reads from `package.json`. */
export type ModuleInfo = { module: string; version: string };

export type Description = ModuleInfo & {
  requires: Record<string, string>;
  errors: Array<{ code: ErrorCode; category: string; exit_code: number; meaning: string }>;
  commands: Array<Omit<CommandSpec, "parse">>;
};

/** What `describe --json` prints: the module, its error codes, and its commands from the command table. */
export function describeModule(info: ModuleInfo): Description {
  return {
    module: info.module,
    version: info.version,
    requires: {},
    errors: (Object.keys(ERROR_CODES) as ErrorCode[]).map((code) => ({
      code,
      category: ERROR_CODES[code].category,
      exit_code: exitCodeOf(code),
      meaning: ERROR_CODES[code].meaning,
    })),
    commands: COMMANDS.map(({ name, usage, summary, arguments: positional, options, output, errors }) => ({
      name,
      usage,
      summary,
      arguments: positional,
      options,
      output,
      errors,
    })),
  };
}

export function renderDescribe(info: ModuleInfo, json: boolean): number {
  const description = describeModule(info);
  if (json) {
    printJson(description);
    return 0;
  }
  const lines = [`${description.module} ${description.version}`, "Commands:"];
  for (const command of description.commands) {
    lines.push(`  ${usageLine(command)}`, `      ${command.summary}`);
  }
  lines.push("Error codes:");
  for (const error of description.errors) lines.push(`  ${error.code} (exit ${error.exit_code}): ${error.meaning}`);
  lines.push("Exit codes by category:");
  for (const [category, { exitCode, meaning }] of Object.entries(ERROR_CATEGORIES))
    lines.push(`  ${exitCode} ${category}: ${meaning}`);
  console.log(lines.join("\n"));
  return 0;
}

/** Prints `library <version>`, or the module and version as JSON. */
export function renderVersion(info: ModuleInfo, json: boolean): number {
  if (json) printJson({ module: info.module, version: info.version });
  else console.log(`${info.module} ${info.version}`);
  return 0;
}

export function renderHelp(): number {
  console.log(helpText());
  return 0;
}

function printJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

/**
 * Writes a failure as a typed error object on standard output with `--json`,
 * or as `ERROR: <message>` on standard error, and returns its category's exit code.
 * Any other error is external and shows only `command failed`, so that no
 * store path leaves the Library (rule V).
 */
export function renderError(error: unknown, json: boolean): number {
  const typed = error instanceof LibraryError ? error : new LibraryError("external", "command failed");
  if (json) printJson({ error: { code: typed.code, message: typed.message, details: typed.details } });
  else console.error(`ERROR: ${typed.message}`);
  return exitCodeOf(typed.code);
}

function printWarnings(warnings: string[]): void {
  for (const warning of warnings) console.error(`WARNING: ${warning}`);
}

function printEntryList(entries: Entry[], json: boolean): void {
  if (json) {
    printJson({ entries: entries.map(summaryOf) });
    return;
  }
  for (const entry of entries) console.log(compactEntry(entry));
}

export function renderFind(result: FindResult, json: boolean): number {
  printWarnings(result.warnings);
  if (result.error) return renderError(result.error, json);
  printEntryList(result.entries, json);
  return result.exitCode;
}

export function renderList(result: ListResult, json: boolean): number {
  printWarnings(result.warnings);
  if (result.error) return renderError(result.error, json);
  printEntryList(result.entries, json);
  return result.exitCode;
}

export function renderShow(result: ShowResult, json: boolean): number {
  printWarnings(result.warnings);
  if (result.error) return renderError(result.error, json);
  const entry = result.entry!;
  if (json) {
    const output: Record<string, unknown> = {
      id: entry.id,
      shelf: entry.shelf,
      frontmatter: entry.frontmatter,
      title: entry.title,
      content: result.content,
    };
    if (result.section) output.section = result.section;
    printJson(output);
  } else {
    console.log(`${entry.shelf}/${entry.id}`);
    console.log(result.section ? `${entry.frontmatterRaw}\n${result.content}` : entry.raw.trimEnd());
  }
  return result.exitCode;
}

export function renderCheck(result: CheckCommandResult, json: boolean): number {
  if (result.error) return renderError(result.error, json);
  if (json) {
    printJson({ ok: result.result.errors.length === 0, ...result.result });
  } else {
    for (const warning of result.result.warnings) console.log(`WARNING: ${warning}`);
    for (const error of result.result.errors) console.log(`ERROR: ${error}`);
    if (!result.result.errors.length) console.log("check: ok");
  }
  return result.exitCode;
}

/** Prints what `shelf create`, `shelf clone`, or `shelf remote` did, or the error. */
export function renderShelfResult(command: ShelfCommand, result: ShelfResult, json: boolean): number {
  printWarnings(result.warnings);
  if (!json) for (const item of result.created) console.log(`created ${item}`);
  if (result.error) return renderError(result.error, json);
  const name = JSON.stringify(result.shelf);
  if (json) {
    printJson(command === "shelf remote" ? { shelf: result.shelf } : { shelf: result.shelf, created: result.created });
  } else if (command === "shelf remote") {
    console.log(`set the remote of shelf ${name}`);
  } else if (command === "shelf clone") {
    console.log(`registered shelf ${name}`);
  } else if (!result.created.length) {
    console.log(
      result.alreadyRegistered ? `shelf ${name} is already registered; its remote is set` : `registered shelf ${name}`,
    );
  }
  return result.exitCode;
}

/**
 * Prints the registered shelves. The text output shows each shelf's path for the
 * owner; the JSON output never carries a path (rule V, ADR 0006).
 */
export function renderShelfList(result: ShelfListResult, json: boolean): number {
  printWarnings(result.warnings);
  if (result.error) return renderError(result.error, json);
  if (json) {
    printJson({
      shelves: result.shelves.map(({ name, entries, status, has_remote, inside_library_root }) => ({
        name,
        entries,
        status,
        has_remote,
        inside_library_root,
      })),
    });
  } else {
    for (const shelf of result.shelves) {
      const count = `${shelf.entries} ${shelf.entries === 1 ? "entry" : "entries"}`;
      console.log(
        `${shelf.name} · ${count} · ${shelf.status} · ${shelf.has_remote ? "remote" : "no remote"} · ${shelf.path}`,
      );
    }
    printWarnings(
      result.shelves
        .filter((shelf) => shelf.inside_library_root)
        .map((shelf) => `shelf ${shelf.name} lies inside the Library root; a shelf must lie outside it`),
    );
  }
  return result.exitCode;
}

/** Prints each synced shelf and whether its sync succeeded. */
export function renderShelfSync(result: ShelfSyncResult, json: boolean): number {
  printWarnings(result.warnings);
  if (result.error) return renderError(result.error, json);
  if (json) printJson({ shelves: result.shelves });
  else for (const shelf of result.shelves) console.log(`${shelf.name} · ${shelf.synced ? "synced" : "sync failed"}`);
  return result.exitCode;
}

/** Prints warnings that come before a command runs, such as the registry migration. */
export function renderWarnings(warnings: string[]): void {
  printWarnings(warnings);
}

/** Prints `<shelf>/<id> · <status>`, or JSON with `shelf`, `id`, and `status`, or the error. */
export function renderWrite(result: WriteResult, json: boolean): number {
  printWarnings(result.warnings);
  if (result.error) return renderError(result.error, json);
  if (json) {
    const output: Record<string, unknown> = {};
    if (result.shelf !== undefined) output.shelf = result.shelf;
    if (result.id !== undefined) output.id = result.id;
    if (result.status !== undefined) output.status = result.status;
    printJson(output);
  } else if (result.status !== undefined) {
    console.log(`${result.shelf}/${result.id} · ${result.status}`);
  }
  return result.exitCode;
}
