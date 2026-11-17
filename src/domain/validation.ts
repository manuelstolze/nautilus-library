import {
  ALLOWED_FIELDS,
  ENTRY_STATUSES,
  ENTRY_TYPES,
  REQUIRED_FIELDS,
  SECTIONS,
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
    const entryIds = new Set(shelf.entries.map((entry) => entry.id));

    for (const entry of shelf.entries) {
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
        for (const id of stringList(fields, field)) checkIdForm(file, `${kind} ID`, id, errors);
      }
      for (const tag of stringList(fields, "tags")) {
        if (!shelf.tags.has(tag)) {
          errors.push(`${file}: tag ${JSON.stringify(tag)} is not defined in ${shelf.name}/tags.toml`);
        }
      }

      const replacedBy = scalar(fields, "replaced-by");
      if ("replaced-by" in fields) {
        if (!replacedBy || !entryIds.has(replacedBy)) {
          errors.push(`${file}: replaced-by ${JSON.stringify(replacedBy ?? "")} does not name an entry`);
        }
        if (status !== "archived") errors.push(`${file}: replaced-by is only allowed on archived entries`);
      }
      for (const target of relativeLinks(entry.body)) {
        const fact = linkFacts(entry, target);
        if (fact.targetShelf && fact.targetShelf !== shelf.name) {
          errors.push(`${file}: relative entry link ${JSON.stringify(target)} points to shelf ${JSON.stringify(fact.targetShelf)}`);
        } else if (fact.insideEntries && !fact.exists) {
          errors.push(`${file}: relative entry link ${JSON.stringify(target)} does not exist`);
        }
      }

      const normalized = entry.raw.replace(/\r\n/g, "\n");
      const lineCount = normalized.split("\n").length - (normalized.endsWith("\n") ? 1 : 0);
      if (lineCount > 150) warnings.push(`${file}: entry has ${lineCount} lines; keep entries under about 150 lines`);
    }
  }

  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}
