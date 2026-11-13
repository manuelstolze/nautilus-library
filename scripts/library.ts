#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse as parseToml } from "smol-toml";
import {
  ENTRY_STATUSES,
  ENTRY_TYPES,
  checkIdForm,
  type Entry,
  type EntryStatus,
  type EntryType,
  compactEntry,
  scalar,
  stringList,
  summaryOf,
} from "../src/domain/entry.ts";
import { readFrontmatter, markdownStructure } from "../src/domain/markdown.ts";
import { LibraryIndex, type Snapshot } from "../src/domain/library.ts";
import { filterEntry, staleEntries } from "../src/domain/queries.ts";
import { validateLibrary as validateSnapshot, type CheckResult } from "../src/domain/validation.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = "data";
type Command = "find" | "show" | "list" | "check" | "init";
type Options = {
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export class Library {
  readonly root: string;
  readonly dataRoot: string;
  readonly entries: Entry[] = [];
  readonly loadErrors: string[] = [];
  readonly tags = new Set<string>();
  readonly index: LibraryIndex;
  readonly hasData: boolean;
  readonly hasGit: boolean;
  private readonly paths = new Map<Entry, string>();

  constructor(root: string) {
    this.root = resolve(root);
    this.dataRoot = join(this.root, DATA_DIR);
    this.hasData = existsSync(this.dataRoot);
    this.hasGit = existsSync(join(this.dataRoot, ".git"));
    if (this.hasData) {
      this.loadTags();
      this.loadEntries();
    }
    this.index = new LibraryIndex(this.entries);
  }

  snapshot(): Snapshot {
    return {
      entries: this.entries,
      tags: this.tags,
      loadErrors: this.loadErrors,
      hasData: this.hasData,
      hasGit: this.hasGit,
    };
  }

  absolutePath(entry: Entry): string | undefined {
    return this.paths.get(entry);
  }

  get(id: string): Entry | undefined {
    return this.index.get(id);
  }

  private loadTags(): void {
    const path = join(this.dataRoot, "tags.toml");
    if (!existsSync(path)) {
      this.loadErrors.push(`${DATA_DIR}/tags.toml is missing`);
      return;
    }
    try {
      const parsed: unknown = parseToml(readFileSync(path, "utf8"));
      if (!isRecord(parsed)) {
        this.loadErrors.push(`${DATA_DIR}/tags.toml: expected a TOML table`);
        return;
      }
      for (const [tag, description] of Object.entries(parsed)) {
        this.tags.add(tag);
        if (typeof description !== "string") {
          this.loadErrors.push(`${DATA_DIR}/tags.toml: description for ${JSON.stringify(tag)} must be a string`);
        }
      }
    } catch (error) {
      this.loadErrors.push(`${DATA_DIR}/tags.toml: invalid TOML: ${errorMessage(error)}`);
    }
  }

  private loadEntries(): void {
    const folder = join(this.dataRoot, "entries");
    if (!existsSync(folder)) return;
    let files;
    try {
      files = readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isFile()).sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
      this.loadErrors.push(`${DATA_DIR}/entries/: cannot read entries: ${errorMessage(error)}`);
      return;
    }

    for (const file of files) {
      const path = join(folder, file.name);
      const label = relative(this.root, path);
      if (!file.name.endsWith(".md")) {
        this.loadErrors.push(`${label}: file is not Markdown`);
        continue;
      }
      const id = file.name.slice(0, -3);
      checkIdForm(label, "ID", id, this.loadErrors);
      try {
        const raw = readFileSync(path, "utf8");
        const parseErrors: string[] = [];
        const parsed = readFrontmatter(raw, label, parseErrors);
        const structure = markdownStructure(parsed.body);
        this.loadErrors.push(...parseErrors);
        const entry: Entry = { id, file: label, raw, ...parsed, ...structure };
        this.entries.push(entry);
        this.paths.set(entry, path);
      } catch (error) {
        this.loadErrors.push(`${label}: cannot read entry: ${errorMessage(error)}`);
      }
    }
  }
}

export function validateLibrary(library: Library): CheckResult {
  return validateSnapshot(library.snapshot(), (entry, target) => {
    const source = library.absolutePath(entry);
    if (!source) return { insideEntries: false, exists: false };
    const file = target.split(/[?#]/, 1)[0];
    const destination = resolve(dirname(source), file);
    const entriesFolder = join(library.dataRoot, "entries");
    const fromEntries = relative(entriesFolder, destination);
    if (fromEntries === ".." || fromEntries.startsWith(`..${sep}`) || isAbsolute(fromEntries)) {
      return { insideEntries: false, exists: false };
    }
    try {
      return { insideEntries: true, exists: existsSync(destination) && statSync(destination).isFile() };
    } catch {
      return { insideEntries: true, exists: false };
    }
  });
}

function parseArgs(argv: string[]): Options {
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

function printJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

function printEntryList(entries: Entry[], json: boolean): void {
  if (json) {
    printJson({ entries: entries.map(summaryOf) });
    return;
  }
  for (const entry of entries) console.log(compactEntry(entry));
}

// Creates whatever part of data/ is missing. Never overwrites and never commits.
export function initData(root: string): { created: string[]; errors: string[] } {
  const dataRoot = join(resolve(root), DATA_DIR);
  const created: string[] = [];
  const errors: string[] = [];
  if (!existsSync(join(dataRoot, ".git"))) {
    const result = spawnSync("git", ["init", "--quiet", dataRoot], { encoding: "utf8" });
    if (result.error) errors.push(`could not run git init: ${result.error.message}`);
    else if (result.status !== 0) errors.push(`git init ${DATA_DIR} failed: ${result.stderr.trim()}`);
    else created.push(`${DATA_DIR}/.git`);
  }
  if (errors.length) return { created, errors };
  const entriesFolder = join(dataRoot, "entries");
  if (!existsSync(entriesFolder)) {
    mkdirSync(entriesFolder);
    created.push(`${DATA_DIR}/entries/`);
  }
  const tagsPath = join(dataRoot, "tags.toml");
  if (!existsSync(tagsPath)) {
    const starter = join(resolve(root), "templates/tags.toml");
    if (!existsSync(starter)) errors.push("templates/tags.toml is missing; cannot create starter tags");
    else {
      copyFileSync(starter, tagsPath);
      created.push(`${DATA_DIR}/tags.toml`);
    }
  }
  return { created, errors };
}

function mainError(message: string, json: boolean): number {
  if (json) printJson({ error: message });
  else console.error(message);
  return 2;
}

export function main(
  argv = process.argv.slice(2),
  root = ROOT,
  referenceDate = new Date(),
): number {
  let options: Options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(errorMessage(error));
    return 2;
  }

  if (options.command === "init") {
    const result = initData(root);
    if (options.json) {
      printJson({ ok: result.errors.length === 0, ...result });
    } else {
      for (const path of result.created) console.log(`created ${path}`);
      for (const error of result.errors) console.log(`ERROR: ${error}`);
      if (!result.errors.length && !result.created.length) console.log(`init: ${DATA_DIR}/ is already set up`);
    }
    return result.errors.length ? 1 : 0;
  }

  const library = new Library(root);
  if (options.command === "check") {
    const result = validateLibrary(library);
    if (options.json) {
      printJson({ ok: result.errors.length === 0, ...result });
    } else {
      for (const warning of result.warnings) console.log(`WARNING: ${warning}`);
      for (const error of result.errors) console.log(`ERROR: ${error}`);
      if (!result.errors.length) console.log("check: ok");
    }
    return result.errors.length ? 1 : 0;
  }

  if (options.command === "find") {
    const entries = library.entries.filter((entry) => filterEntry(entry, options)).sort((a, b) => a.id.localeCompare(b.id));
    printEntryList(entries, options.json);
    return 0;
  }

  if (options.command === "list") {
    let entries = [...library.entries];
    if (options.status) entries = entries.filter((entry) => scalar(entry.frontmatter, "status") === options.status);
    if (options.stale) entries = staleEntries(entries, options.months, referenceDate);
    entries.sort((a, b) => a.id.localeCompare(b.id));
    printEntryList(entries, options.json);
    return 0;
  }

  const entry = library.get(options.id!);
  if (!entry) return mainError(`unknown entry ID: ${options.id}`, options.json);
  if (options.command === "show") {
    let content = entry.body.trimStart();
    let sectionName: string | undefined;
    if (options.section) {
      const section = entry.sections.find((item) => item.name === options.section);
      if (!section) return mainError(`unknown section ${JSON.stringify(options.section)} for ${entry.id}`, options.json);
      content = section.content;
      sectionName = section.name;
    }
    if (options.json) {
      const result: Record<string, unknown> = {
        id: entry.id,
        frontmatter: entry.frontmatter,
        title: entry.title,
        content,
      };
      if (sectionName) result.section = sectionName;
      printJson(result);
    } else {
      console.log(options.section ? `${entry.frontmatterRaw}\n${content}` : entry.raw.trimEnd());
    }
    return 0;
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main();
}
