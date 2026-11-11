#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse as parseToml } from "smol-toml";

type EntryType = "concept" | "how-to" | "spike" | "reference" | "troubleshooting";
type EntryStatus = "draft" | "approved" | "archived";
type FieldValue = string | string[];
type Frontmatter = Record<string, FieldValue>;
type Section = { name: string; content: string };
type Entry = {
  id: string;
  path: string;
  raw: string;
  frontmatterRaw: string;
  body: string;
  frontmatter: Frontmatter;
  title: string | null;
  sections: Section[];
};
type CheckResult = { errors: string[]; warnings: string[] };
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

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = "data";
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ENTRY_TYPES = new Set<EntryType>(["concept", "how-to", "spike", "reference", "troubleshooting"]);
const ENTRY_STATUSES = new Set<EntryStatus>(["draft", "approved", "archived"]);
const LIST_FIELDS = new Set(["systems", "repositories", "externals", "tags"]);
const ALLOWED_FIELDS = new Set([
  "type",
  "summary",
  "status",
  "reviewed",
  "systems",
  "repositories",
  "externals",
  "tags",
  "sonar",
  "replaced-by",
]);
const SECTIONS: Record<EntryType, string[]> = {
  concept: ["What it is", "How it works", "Related"],
  "how-to": ["Goal", "Prerequisites", "Steps", "Check"],
  spike: ["Question", "Answer", "Evidence", "Limits"],
  reference: ["Facts", "Source"],
  troubleshooting: ["Symptom", "Cause", "Fix"],
};
const REQUIRED_FIELDS = ["type", "summary", "status"];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function scalar(frontmatter: Frontmatter, key: string): string | undefined {
  const value = frontmatter[key];
  return typeof value === "string" ? value : undefined;
}

function stringList(frontmatter: Frontmatter, key: string): string[] {
  const value = frontmatter[key];
  return Array.isArray(value) ? value : [];
}

function readFrontmatter(raw: string, label: string, errors: string[]): {
  frontmatter: Frontmatter;
  frontmatterRaw: string;
  body: string;
} {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  if (lines[0]?.trim() !== "---") {
    errors.push(`${label}: frontmatter must start with ---`);
    return { frontmatter: {}, frontmatterRaw: "", body: raw };
  }
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
  if (end < 0) {
    errors.push(`${label}: frontmatter is missing its closing ---`);
    return { frontmatter: {}, frontmatterRaw: "", body: raw };
  }

  const frontmatter: Frontmatter = {};
  for (const [index, line] of lines.slice(1, end).entries()) {
    if (!line.trim()) continue;
    const colon = line.indexOf(":");
    if (colon < 1) {
      errors.push(`${label}: invalid frontmatter line ${index + 2}`);
      continue;
    }
    const key = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (!key) {
      errors.push(`${label}: invalid frontmatter key on line ${index + 2}`);
      continue;
    }
    if (Object.hasOwn(frontmatter, key)) {
      errors.push(`${label}: duplicate frontmatter field ${JSON.stringify(key)}`);
      continue;
    }
    frontmatter[key] = LIST_FIELDS.has(key)
      ? value.split(",").map((item) => item.trim()).filter(Boolean)
      : value;
  }

  return {
    frontmatter,
    frontmatterRaw: `${lines.slice(0, end + 1).join("\n")}\n`,
    body: lines.slice(end + 1).join("\n"),
  };
}

function markdownStructure(body: string): { title: string | null; sections: Section[] } {
  const lines = body.split("\n");
  let fence: "```" | "~~~" | null = null;
  const headings: Array<{ level: number; name: string; line: number }> = [];
  for (const [index, line] of lines.entries()) {
    const fenceMatch = line.match(/^\s*(```|~~~)/);
    if (fenceMatch) {
      if (!fence) fence = fenceMatch[1] as "```" | "~~~";
      else if (fenceMatch[1] === fence) fence = null;
      continue;
    }
    if (fence) continue;
    const match = line.match(/^\s*(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (match) headings.push({ level: match[1].length, name: match[2].trim(), line: index });
  }

  const title = headings[0]?.level === 1 && headings[0].name ? headings[0].name : null;
  const sectionHeads = headings.filter((heading) => heading.level === 2);
  const sections = sectionHeads.map((heading, index) => {
    const next = sectionHeads[index + 1];
    return {
      name: heading.name,
      content: lines.slice(heading.line, next?.line ?? lines.length).join("\n").trimEnd(),
    };
  });
  return { title, sections };
}

export class Library {
  readonly root: string;
  readonly dataRoot: string;
  readonly entries: Entry[] = [];
  readonly loadErrors: string[] = [];
  readonly tags = new Set<string>();
  readonly byId = new Map<string, Entry>();

  constructor(root: string) {
    this.root = resolve(root);
    this.dataRoot = join(this.root, DATA_DIR);
    if (!existsSync(this.dataRoot)) return;
    this.loadTags();
    this.loadEntries();
    for (const entry of this.entries) {
      if (!this.byId.has(entry.id)) this.byId.set(entry.id, entry);
    }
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
        this.entries.push({ id, path, raw, ...parsed, ...structure });
      } catch (error) {
        this.loadErrors.push(`${label}: cannot read entry: ${errorMessage(error)}`);
      }
    }
  }

  get(id: string): Entry | undefined {
    return this.byId.get(id);
  }
}

function checkIdForm(file: string, name: string, id: string, errors: string[]): void {
  if (!ID_PATTERN.test(id)) errors.push(`${file}: ${name} ${JSON.stringify(id)} is not lowercase kebab-case`);
}

function entryLabel(library: Library, entry: Entry): string {
  return relative(library.root, entry.path);
}

function checkLinks(library: Library, entry: Entry, errors: string[]): void {
  const entriesFolder = join(library.dataRoot, "entries");
  for (const match of entry.body.matchAll(/\]\(([^)]+)\)/g)) {
    let target = match[1].trim();
    if (target.startsWith("<") && target.includes(">")) {
      target = target.slice(1, target.indexOf(">"));
    } else {
      target = target.split(/\s+/, 1)[0];
    }
    if (!target || target.startsWith("#") || target.startsWith("/") || target.startsWith("//") || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    const file = target.split(/[?#]/, 1)[0];
    if (!file.endsWith(".md")) continue;
    const destination = resolve(dirname(entry.path), file);
    const fromEntries = relative(entriesFolder, destination);
    if (fromEntries === ".." || fromEntries.startsWith(`..${sep}`) || isAbsolute(fromEntries)) continue;
    try {
      if (!existsSync(destination) || !statSync(destination).isFile()) {
        errors.push(`${entryLabel(library, entry)}: relative entry link ${JSON.stringify(target)} does not exist`);
      }
    } catch {
      errors.push(`${entryLabel(library, entry)}: relative entry link ${JSON.stringify(target)} does not exist`);
    }
  }
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function validateLibrary(library: Library): CheckResult {
  const errors = [...library.loadErrors];
  const warnings: string[] = [];
  if (!existsSync(library.dataRoot)) {
    warnings.push(`${DATA_DIR}/ not found; the Library has no data. Set it up with: npm run library -- init`);
  } else if (!existsSync(join(library.dataRoot, ".git"))) {
    warnings.push(`${DATA_DIR}/ is not a Git repository; approvals cannot be committed. Set it up with: npm run library -- init`);
  }
  const entryIds = new Set(library.entries.map((entry) => entry.id));

  for (const entry of library.entries) {
    const file = entryLabel(library, entry);
    const fields = entry.frontmatter;
    for (const key of Object.keys(fields)) {
      if (!ALLOWED_FIELDS.has(key)) errors.push(`${file}: unknown frontmatter field ${JSON.stringify(key)}`);
    }
    for (const key of REQUIRED_FIELDS) {
      if (!(key in fields)) errors.push(`${file}: missing required frontmatter field ${JSON.stringify(key)}`);
    }

    const type = scalar(fields, "type");
    if (type !== undefined && !ENTRY_TYPES.has(type as EntryType)) errors.push(`${file}: invalid type ${JSON.stringify(type)}`);
    const summary = scalar(fields, "summary");
    if ("summary" in fields && (!summary || !summary.trim())) errors.push(`${file}: summary must not be empty`);
    const status = scalar(fields, "status");
    if (status !== undefined && !ENTRY_STATUSES.has(status as EntryStatus)) errors.push(`${file}: invalid status ${JSON.stringify(status)}`);
    if (status === "approved" && !scalar(fields, "reviewed")?.trim()) {
      errors.push(`${file}: reviewed is required for approved entries`);
    }

    if (!entry.title) errors.push(`${file}: missing title as the first heading`);
    if (type && ENTRY_TYPES.has(type as EntryType)) {
      const expected = SECTIONS[type as EntryType];
      const actualNames = entry.sections.map((section) => section.name);
      for (const section of expected) {
        if (!actualNames.includes(section)) errors.push(`${file}: missing section ${JSON.stringify(section)}`);
      }
      for (const section of actualNames) {
        if (!expected.includes(section)) errors.push(`${file}: unknown section ${JSON.stringify(section)}`);
      }
      for (const section of new Set(actualNames)) {
        if (actualNames.filter((name) => name === section).length > 1) {
          errors.push(`${file}: duplicate section ${JSON.stringify(section)}`);
        }
      }
    }

    for (const [field, kind] of [
      ["systems", "system"],
      ["repositories", "repository"],
      ["externals", "external"],
    ] as const) {
      for (const id of stringList(fields, field)) {
        checkIdForm(file, `${kind} ID`, id, errors);
      }
    }
    for (const tag of stringList(fields, "tags")) {
      if (!library.tags.has(tag)) errors.push(`${file}: tag ${JSON.stringify(tag)} is not defined in ${DATA_DIR}/tags.toml`);
    }

    const replacedBy = scalar(fields, "replaced-by");
    if ("replaced-by" in fields) {
      if (!replacedBy || !entryIds.has(replacedBy)) errors.push(`${file}: replaced-by ${JSON.stringify(replacedBy ?? "")} does not name an entry`);
      if (status !== "archived") errors.push(`${file}: replaced-by is only allowed on archived entries`);
    }
    checkLinks(library, entry, errors);

    const normalized = entry.raw.replace(/\r\n/g, "\n");
    const lineCount = normalized.split("\n").length - (normalized.endsWith("\n") ? 1 : 0);
    if (lineCount > 150) warnings.push(`${file}: entry has ${lineCount} lines; keep entries under about 150 lines`);
  }

  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

function subtractMonths(date: Date, months: number): string {
  const year = date.getUTCFullYear();
  const monthIndex = date.getUTCMonth() - months;
  const targetYear = year + Math.floor(monthIndex / 12);
  const targetMonth = (monthIndex % 12 + 12) % 12;
  const day = date.getUTCDate();
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(day, lastDay))).toISOString().slice(0, 10);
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

function summaryOf(entry: Entry): Record<string, string | null> {
  return {
    id: entry.id,
    type: scalar(entry.frontmatter, "type") ?? null,
    status: scalar(entry.frontmatter, "status") ?? null,
    summary: scalar(entry.frontmatter, "summary") ?? null,
    title: entry.title,
  };
}

function compactEntry(entry: Entry): string {
  const item = summaryOf(entry);
  return `${item.id} · ${item.type ?? ""} · ${item.status ?? ""} · ${item.summary ?? ""}`;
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

function filterEntry(entry: Entry, options: Options): boolean {
  const status = scalar(entry.frontmatter, "status");
  if (!options.all && options.command === "find" && status === "archived") return false;
  if (options.type && scalar(entry.frontmatter, "type") !== options.type) return false;
  if (options.system && !stringList(entry.frontmatter, "systems").includes(options.system)) return false;
  if (options.repo && !stringList(entry.frontmatter, "repositories").includes(options.repo)) return false;
  if (options.external && !stringList(entry.frontmatter, "externals").includes(options.external)) return false;
  if (options.tag && !stringList(entry.frontmatter, "tags").includes(options.tag)) return false;
  if (options.status && status !== options.status) return false;
  if (options.text) {
    const text = options.text.toLowerCase();
    const searchable = [entry.id, entry.title ?? "", scalar(entry.frontmatter, "summary") ?? ""].join(" ").toLowerCase();
    if (!searchable.includes(text)) return false;
  }
  return true;
}

function getStaleEntries(entries: Entry[], months: number, referenceDate: Date): Entry[] {
  const cutoff = subtractMonths(referenceDate, months);
  return entries.filter((entry) => {
    if (scalar(entry.frontmatter, "status") !== "approved") return false;
    const reviewed = scalar(entry.frontmatter, "reviewed");
    return Boolean(reviewed && validDate(reviewed) && reviewed < cutoff);
  });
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
    if (options.stale) entries = getStaleEntries(entries, options.months, referenceDate);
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
