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
import type { InitResult } from "../commands/init.ts";
import type { ListResult } from "../commands/list.ts";
import type { ShowResult } from "../commands/show.ts";

export type Command = "find" | "show" | "list" | "check" | "init";
export type Options = {
  command: Command;
  json: boolean;
  all: boolean;
  text?: string;
  id?: string;
  section?: string;
  type?: string;
  system?: string;
  repo?: string;
  external?: string;
  tag?: string;
  status?: string;
  stale: boolean;
  months: number;
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function printJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

export function parseArgs(argv: string[]): Options {
  const [commandValue, ...rest] = argv;
  if (!["find", "show", "list", "check", "init"].includes(commandValue)) {
    throw new Error("usage: library <find|show|list|check|init> [arguments] [--json]");
  }
  const command = commandValue as Command;
  const options: Options = { command, json: false, all: false, stale: false, months: 6 };
  const positional: string[] = [];
  const values = new Map<string, string>();
  const valueOptions: Record<Command, string[]> = {
    find: ["--type", "--system", "--repo", "--external", "--tag", "--status"],
    show: ["--section"],
    list: ["--status"],
    check: [],
    init: [],
  };

  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index];
    if (argument === "--json") {
      options.json = true;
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

  if (command === "find") {
    if (positional.length > 1) throw new Error("find accepts at most one text value");
    options.text = positional[0];
    options.type = values.get("--type");
    options.system = values.get("--system");
    options.repo = values.get("--repo");
    options.external = values.get("--external");
    options.tag = values.get("--tag");
    options.status = values.get("--status");
    if (options.type && !ENTRY_TYPES.has(options.type as EntryType)) throw new Error(`invalid type filter: ${options.type}`);
    if (options.status && !ENTRY_STATUSES.has(options.status as EntryStatus)) throw new Error(`invalid status filter: ${options.status}`);
  } else if (command === "show") {
    if (positional.length !== 1) throw new Error("show requires one entry ID");
    options.id = positional[0];
    options.section = values.get("--section");
  } else if (command === "list") {
    if (positional.length) throw new Error("list accepts no positional arguments");
    options.status = values.get("--status");
    if (options.status && !ENTRY_STATUSES.has(options.status as EntryStatus)) throw new Error(`invalid status filter: ${options.status}`);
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

function printEntryList(entries: Entry[], json: boolean): void {
  if (json) {
    printJson({ entries: entries.map(summaryOf) });
    return;
  }
  for (const entry of entries) console.log(compactEntry(entry));
}

export function renderFind(entries: Entry[], json: boolean): void {
  printEntryList(entries, json);
}

export function renderList(result: ListResult, json: boolean): number {
  printEntryList(result.entries, json);
  return result.exitCode;
}

export function renderShow(result: ShowResult, json: boolean): number {
  if (result.error) return renderError(result.error, json);
  const entry = result.entry!;
  if (json) {
    const output: Record<string, unknown> = {
      id: entry.id,
      frontmatter: entry.frontmatter,
      title: entry.title,
      content: result.content,
    };
    if (result.section) output.section = result.section;
    printJson(output);
  } else {
    console.log(result.section ? `${entry.frontmatterRaw}\n${result.content}` : entry.raw.trimEnd());
  }
  return result.exitCode;
}

export function renderCheck(result: CheckCommandResult, json: boolean): number {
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
    printJson({ ok: result.exitCode === 0, created: result.created, errors: result.errors });
  } else {
    for (const path of result.created) console.log(`created ${path}`);
    for (const error of result.errors) console.log(`ERROR: ${error}`);
    if (!result.errors.length && !result.created.length) console.log("init: data/ is already set up");
  }
  return result.exitCode;
}

