import {
  ENTRY_STATUSES,
  ENTRY_TYPES,
  type Entry,
  type EntryStatus,
  type EntryType,
  compactEntry,
  summaryOf,
} from "../domain/entry.ts";
import type { CheckCommandResult } from "../commands/check.ts";
import type { FindResult } from "../commands/find.ts";
import type { InitResult } from "../commands/init.ts";
import type { ListResult } from "../commands/list.ts";
import type { ShelvesResult } from "../commands/shelves.ts";
import type { ShowResult } from "../commands/show.ts";
import type { WriteResult } from "../commands/write.ts";

const COMMANDS = ["find", "show", "list", "check", "init", "shelves", "add", "edit", "retype", "approve", "archive", "tag"] as const;
export type Command = (typeof COMMANDS)[number];
export const WRITE_USAGE: Record<"add" | "edit" | "retype" | "approve" | "archive" | "tag", string> = {
  add: "usage: library add <type> <id> [--shelf <name>] [--origin agent] [--json] < entry.md",
  edit: "usage: library edit <id|shelf/id> [--section <name>] [--small-fix] [--shelf <name>] [--json] < content.md",
  retype: "usage: library retype <id|shelf/id> <type> [--date <YYYY-MM-DD>] [--shelf <name>] [--json] < body.md",
  approve: "usage: library approve <id|shelf/id> [--shelf <name>] [--json]",
  archive: "usage: library archive <id|shelf/id> [--replaced-by <id>] [--shelf <name>] [--json]",
  tag: "usage: library tag add <name> <meaning> [--shelf <name>] [--json]",
};
export type Options = {
  command: Command;
  json: boolean;
  all: boolean;
  stale: boolean;
  months: number;
  text?: string;
  id?: string;
  section?: string;
  type?: string;
  system?: string;
  repo?: string;
  external?: string;
  tag?: string;
  status?: string;
  contact?: string;
  date?: string;
  shelf?: string;
  name?: string;
  path?: string;
  makeDefault: boolean;
  smallFix: boolean;
  replacedBy?: string;
  meaning?: string;
  origin?: "agent";
  sort?: "created";
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function printJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

export function parseArgs(argv: string[]): Options {
  const [commandValue, ...rest] = argv;
  if (!(COMMANDS as readonly string[]).includes(commandValue)) {
    throw new Error("usage: library <find|show|list|check|init|shelves|add|edit|retype|approve|archive|tag add> [arguments] [--json]");
  }
  const command = commandValue as Command;
  const options: Options = { command, json: false, all: false, stale: false, months: 6, makeDefault: false, smallFix: false };
  const positional: string[] = [];
  const values = new Map<string, string>();
  const valueOptions: Record<Command, string[]> = {
    find: ["--type", "--system", "--repo", "--external", "--tag", "--status", "--contact", "--shelf"],
    show: ["--section", "--shelf"],
    list: ["--status", "--shelf", "--origin", "--sort"],
    check: ["--shelf"],
    init: [],
    shelves: [],
    add: ["--shelf", "--origin"],
    edit: ["--section", "--shelf"],
    retype: ["--date", "--shelf"],
    approve: ["--shelf"],
    archive: ["--replaced-by", "--shelf"],
    tag: ["--shelf"],
  };

  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index];
    if (argument === "--json") {
      options.json = true;
      continue;
    }
    if (argument === "--default" && command === "init") {
      options.makeDefault = true;
      continue;
    }
    if (argument === "--small-fix" && command === "edit") {
      options.smallFix = true;
      continue;
    }
    if (argument === "--all" && command === "find") {
      options.all = true;
      continue;
    }
    if (argument === "--stale" && command === "list") {
      options.stale = true;
      const next = rest[index + 1];
      if (next && !next.startsWith("--")) {
        if (!/^\d+$/.test(next)) throw new Error("--stale months must be a non-negative integer");
        options.months = Number(next);
        index += 1;
      }
      continue;
    }
    if (argument.startsWith("--")) {
      if (!valueOptions[command].includes(argument)) throw new Error(`unknown option for ${command}: ${argument}`);
      const value = rest[index + 1];
      if (!value || value.startsWith("--")) throw new Error(`${argument} requires a value`);
      values.set(argument, value);
      index += 1;
      continue;
    }
    positional.push(argument);
  }

  options.shelf = values.get("--shelf");
  if (command === "find") {
    if (positional.length > 1) throw new Error("find accepts at most one text value");
    options.text = positional[0];
    options.type = values.get("--type");
    options.system = values.get("--system");
    options.repo = values.get("--repo");
    options.external = values.get("--external");
    options.tag = values.get("--tag");
    options.status = values.get("--status");
    options.contact = values.get("--contact");
    if (options.type && !ENTRY_TYPES.has(options.type as EntryType)) throw new Error("invalid type filter");
    if (options.status && !ENTRY_STATUSES.has(options.status as EntryStatus)) throw new Error("invalid status filter");
  } else if (command === "show") {
    if (positional.length !== 1) throw new Error("show requires one entry ID");
    options.id = positional[0];
    options.section = values.get("--section");
  } else if (command === "list") {
    if (positional.length) throw new Error("list accepts no positional arguments");
    options.status = values.get("--status");
    if (options.status && !ENTRY_STATUSES.has(options.status as EntryStatus)) throw new Error("invalid status filter");
    const origin = values.get("--origin");
    if (origin !== undefined && origin !== "agent") throw new Error("invalid origin filter");
    options.origin = origin as "agent" | undefined;
    const sort = values.get("--sort");
    if (sort !== undefined && sort !== "created") throw new Error("invalid sort value");
    options.sort = sort as "created" | undefined;
  } else if (command === "init") {
    if (positional.length < 1 || positional.length > 2) throw new Error("init requires a shelf name and accepts one optional path");
    options.name = positional[0];
    options.path = positional[1];
  } else if (command === "add") {
    if (positional.length !== 2) throw new Error(WRITE_USAGE.add);
    [options.type, options.id] = positional;
    if (!ENTRY_TYPES.has(options.type as EntryType)) throw new Error("invalid type");
    const origin = values.get("--origin");
    if (origin !== undefined && origin !== "agent") throw new Error("invalid origin");
    options.origin = origin as "agent" | undefined;
  } else if (command === "retype") {
    if (positional.length !== 2) throw new Error(WRITE_USAGE.retype);
    [options.id, options.type] = positional;
    options.date = values.get("--date");
    if (!ENTRY_TYPES.has(options.type as EntryType)) throw new Error("invalid type");
  } else if (command === "edit" || command === "approve" || command === "archive") {
    if (positional.length !== 1) throw new Error(WRITE_USAGE[command]);
    options.id = positional[0];
    options.section = values.get("--section");
    options.replacedBy = values.get("--replaced-by");
  } else if (command === "tag") {
    if (positional.length !== 3 || positional[0] !== "add") throw new Error(WRITE_USAGE.tag);
    [, options.name, options.meaning] = positional;
  } else if (positional.length) {
    throw new Error(`${command} accepts no positional arguments`);
  }
  return options;
}

export function renderUsageError(error: unknown): number {
  console.error(errorMessage(error));
  return 2;
}

export function renderError(message: string, json: boolean): number {
  if (json) printJson({ error: message });
  else console.error(message);
  return 2;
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

export function renderInit(result: InitResult, json: boolean): number {
  if (json) {
    printJson({ ok: result.exitCode === 0, shelf: result.shelf, created: result.created, errors: result.errors });
  } else {
    for (const item of result.created) console.log(`created ${item}`);
    for (const error of result.errors) console.log(`ERROR: ${error}`);
    if (!result.errors.length && !result.created.length) {
      console.log(result.alreadyRegistered ? `init: shelf ${JSON.stringify(result.shelf)} is already registered` : `registered shelf ${JSON.stringify(result.shelf)}`);
    }
  }
  return result.exitCode;
}

export function renderShelves(result: ShelvesResult, json: boolean): number {
  if (json) {
    printJson({ shelves: result.shelves });
  } else {
    for (const shelf of result.shelves) {
      const isDefault = shelf.default ? " (default)" : "";
      const count = `${shelf.entries} ${shelf.entries === 1 ? "entry" : "entries"}`;
      console.log(`${shelf.name}${isDefault} · ${count} · ${shelf.status}`);
    }
  }
  return result.exitCode;
}

/** Prints `<shelf>/<id> · <status>`, or JSON with `shelf`, `id`, and `status`, and any errors. */
export function renderWrite(result: WriteResult, json: boolean): number {
  printWarnings(result.warnings);
  if (result.error) return renderError(result.error, json);
  if (json) {
    const output: Record<string, unknown> = {};
    if (result.shelf !== undefined) output.shelf = result.shelf;
    if (result.id !== undefined) output.id = result.id;
    if (result.status !== undefined) output.status = result.status;
    if (result.errors.length) output.errors = result.errors;
    printJson(output);
  } else {
    if (result.status !== undefined) console.log(`${result.shelf}/${result.id} · ${result.status}`);
    for (const error of result.errors) console.error(`ERROR: ${error}`);
  }
  return result.exitCode;
}
