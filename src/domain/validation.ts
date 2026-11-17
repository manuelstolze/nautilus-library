import {
  ALLOWED_FIELDS,
  ENTRY_STATUSES,
  ENTRY_TYPES,
  ID_PATTERN,
  REQUIRED_FIELDS,
  SECTIONS,
  TYPE_ONLY_FIELDS,
  TYPE_REQUIRED_FIELDS,
  checkIdForm,
  scalar,
  stringList,
  type Entry,
  type EntryStatus,
  type EntryType,
} from "./entry.ts";
import type { Snapshot } from "./library.ts";

export type CheckResult = { errors: string[]; warnings: string[] };
export type LinkFact = { insideEntries: boolean; exists: boolean; targetShelf?: string };
export type LinkFacts = (entry: Entry, target: string) => LinkFact;

function relativeLinks(body: string): string[] {
  const targets: string[] = [];
  for (const match of body.matchAll(/\]\(([^)]+)\)/g)) {
    let target = match[1].trim();
    if (target.startsWith("<") && target.includes(">")) {
      target = target.slice(1, target.indexOf(">"));
    } else {
      target = target.split(/\s+/, 1)[0];
    }
    if (!target || target.startsWith("#") || target.startsWith("/") || target.startsWith("//") || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    if (!target.split(/[?#]/, 1)[0].endsWith(".md")) continue;
    targets.push(target);
  }
  return targets;
}

export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

const FENCE_PATTERN = /^ {0,3}(`{3,}|~{3,})/;

/**
 * Tells whether Markdown text holds a fenced code block: an opening fence of at least
 * three backticks or tildes, indented by at most three spaces, and a closing fence of
 * the same character that is at least as long. An indented code block does not count.
 */
export function hasFencedBlock(text: string): boolean {
  let opening: string | null = null;
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    const fence = line.match(FENCE_PATTERN)?.[1];
    if (!fence) continue;
    if (opening === null) opening = fence;
    else if (fence[0] === opening[0] && fence.length >= opening.length && line.trim() === fence) return true;
  }
  return false;
}

export type ShelfContext = {
  shelf: string;
  tags: ReadonlySet<string>;
  /** The type of each entry on the shelf, by ID. */
  entryTypes: ReadonlyMap<string, string | undefined>;
  linkFacts: LinkFacts;
};

/** Maps each entry's ID to its type. */
export function entryTypesOf(entries: readonly Entry[]): Map<string, string | undefined> {
  return new Map(entries.map((entry) => [entry.id, scalar(entry.frontmatter, "type")]));
}

/** Checks one entry against its shelf's tags and entries. */
export function validateEntry(entry: Entry, context: ShelfContext): CheckResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const file = entry.file;
  const fields = entry.frontmatter;
  for (const key of Object.keys(fields)) {
    if (!ALLOWED_FIELDS.has(key)) errors.push(`${file}: unknown frontmatter field ${JSON.stringify(key)}`);
  }
  for (const key of REQUIRED_FIELDS) {
    if (!(key in fields)) errors.push(`${file}: missing required frontmatter field ${JSON.stringify(key)}`);
  }

  const type = scalar(fields, "type");
  if (type !== undefined && !ENTRY_TYPES.has(type as EntryType)) {
    errors.push(`${file}: invalid type ${JSON.stringify(type)}`);
  }
  const summary = scalar(fields, "summary");
  if ("summary" in fields && (!summary || !summary.trim())) errors.push(`${file}: summary must not be empty`);
  const status = scalar(fields, "status");
  if (status !== undefined && !ENTRY_STATUSES.has(status as EntryStatus)) {
    errors.push(`${file}: invalid status ${JSON.stringify(status)}`);
  }
  if (status === "approved" && !scalar(fields, "reviewed")?.trim()) {
    errors.push(`${file}: reviewed is required for approved entries`);
  }

  if (type && ENTRY_TYPES.has(type as EntryType)) {
    for (const key of TYPE_REQUIRED_FIELDS[type as EntryType] ?? []) {
      if (!(key in fields)) errors.push(`${file}: missing required frontmatter field ${JSON.stringify(key)}`);
    }
    for (const key of Object.keys(fields)) {
      const types = Object.hasOwn(TYPE_ONLY_FIELDS, key) ? TYPE_ONLY_FIELDS[key] : undefined;
      if (types && !types.includes(type as EntryType)) {
        errors.push(`${file}: ${key} is only allowed on ${types.join(" and ")} entries`);
      }
    }
  }
  const date = scalar(fields, "date");
  if ("date" in fields && !validDate(date ?? "")) {
    errors.push(`${file}: date ${JSON.stringify(date ?? "")} is not a YYYY-MM-DD date`);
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
  if (type === "snippet") {
    const code = entry.sections.find((section) => section.name === "Code");
    if (code && !hasFencedBlock(code.content)) errors.push(`${file}: section "Code" has no fenced code block`);
  }

  for (const [field, kind] of [
    ["systems", "system"],
    ["repositories", "repository"],
    ["externals", "external"],
  ] as const) {
    for (const id of stringList(fields, field)) checkIdForm(file, `${kind} ID`, id, errors);
  }
  for (const id of stringList(fields, "contacts")) {
    if (!ID_PATTERN.test(id)) {
      checkIdForm(file, "contact ID", id, errors);
    } else if (!context.entryTypes.has(id)) {
      errors.push(`${file}: contact ${JSON.stringify(id)} does not name an entry on shelf ${JSON.stringify(context.shelf)}`);
    } else if (context.entryTypes.get(id) !== "contact") {
      const kind = context.entryTypes.get(id) ?? "untyped";
      errors.push(`${file}: contact ${JSON.stringify(id)} is a ${kind} entry, not a contact`);
    }
  }
  for (const tag of stringList(fields, "tags")) {
    if (!context.tags.has(tag)) {
      errors.push(`${file}: tag ${JSON.stringify(tag)} is not defined in ${context.shelf}/tags.toml`);
    }
  }

  const replacedBy = scalar(fields, "replaced-by");
  if ("replaced-by" in fields) {
    if (!replacedBy || !context.entryTypes.has(replacedBy)) {
      errors.push(`${file}: replaced-by ${JSON.stringify(replacedBy ?? "")} does not name an entry`);
    }
    if (status !== "archived") errors.push(`${file}: replaced-by is only allowed on archived entries`);
  }
  for (const target of relativeLinks(entry.body)) {
    const fact = context.linkFacts(entry, target);
    if (fact.targetShelf && fact.targetShelf !== context.shelf) {
      errors.push(`${file}: relative entry link ${JSON.stringify(target)} points to shelf ${JSON.stringify(fact.targetShelf)}`);
    } else if (fact.insideEntries && !fact.exists) {
      errors.push(`${file}: relative entry link ${JSON.stringify(target)} does not exist`);
    }
  }

  const normalized = entry.raw.replace(/\r\n/g, "\n");
  const lineCount = normalized.split("\n").length - (normalized.endsWith("\n") ? 1 : 0);
  if (lineCount > 150) warnings.push(`${file}: entry has ${lineCount} lines; keep entries under about 150 lines`);
  return { errors, warnings };
}

export function validateLibrary(snapshot: Snapshot, linkFacts: LinkFacts): CheckResult {
  const errors = snapshot.shelves.flatMap((shelf) => shelf.loadErrors);
  const warnings: string[] = [];
  if (snapshot.shelves.length === 0) {
    warnings.push("no shelves; create one with `init <name>`");
  }
  if (snapshot.hasLegacyData) {
    warnings.push("data/ is not used; move entries to a shelf and register it with `init <name> <path>`");
  }

  for (const shelf of snapshot.shelves) {
    if (shelf.status === "missing") errors.push(`${shelf.name}: shelf is missing`);
    if (shelf.status === "not-git") errors.push(`${shelf.name}: shelf is not a Git repository`);
    const context: ShelfContext = {
      shelf: shelf.name,
      tags: shelf.tags,
      entryTypes: entryTypesOf(shelf.entries),
      linkFacts,
    };
    for (const entry of shelf.entries) {
      const result = validateEntry(entry, context);
      errors.push(...result.errors);
      warnings.push(...result.warnings);
    }
  }

  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}
