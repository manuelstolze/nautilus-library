import {
  ENTRY_TYPES,
  ID_PATTERN,
  TYPE_ONLY_FIELDS,
  TYPE_REQUIRED_FIELDS,
  scalar,
  type Entry,
  type EntryType,
  type FieldValue,
  type Frontmatter,
} from "./entry.ts";
import { markdownStructure, sectionRanges, serializeFrontmatter } from "./markdown.ts";

export type Transition = { ok: true; entry: Entry } | { ok: false; refusal: string };

function refuse(refusal: string): Transition {
  return { ok: false, refusal };
}

function qualified(entry: Entry): string {
  return `${entry.shelf}/${entry.id}`;
}

function withFields(frontmatter: Frontmatter, changes: Record<string, FieldValue | undefined>): Frontmatter {
  const next: Frontmatter = { ...frontmatter };
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) delete next[key];
    else next[key] = value;
  }
  return next;
}

/** Builds the changed entry from new fields and an optional new body, keeping the file layout. */
function rebuild(entry: Entry, frontmatter: Frontmatter, body = entry.body): Entry {
  const frontmatterRaw = serializeFrontmatter(entry.frontmatterRaw, frontmatter);
  return { ...entry, frontmatter, frontmatterRaw, body, raw: frontmatterRaw + body, ...markdownStructure(body) };
}

function isArchived(entry: Entry): boolean {
  return scalar(entry.frontmatter, "status") === "archived";
}

function archivedRefusal(entry: Entry, action: string): Transition {
  return refuse(`cannot ${action} ${qualified(entry)}: the entry is archived`);
}

/** The status an edit leaves: an approved entry goes back to draft unless the edit is a small fix. */
function editedStatus(entry: Entry, smallFix: boolean): FieldValue | undefined {
  const status = scalar(entry.frontmatter, "status");
  return status === "approved" && !smallFix ? "draft" : status;
}

/** Refuses an ID for a new entry that is not lowercase kebab-case or that the shelf already has. */
export function newIdRefusal(shelf: string, id: string, existingIds: ReadonlySet<string>): string | undefined {
  if (!ID_PATTERN.test(id)) return "invalid entry ID: use lowercase kebab-case";
  if (existingIds.has(id)) return `entry ${shelf}/${id} already exists`;
  return undefined;
}

/** Makes a new entry a dated draft of the given type, without a review date. */
export function draftNew(
  entry: Entry,
  type: EntryType,
  options: { created: string; origin?: "agent" | undefined },
): Transition {
  if (!ENTRY_TYPES.has(type)) return refuse(`invalid type ${JSON.stringify(type)}`);
  return {
    ok: true,
    entry: rebuild(
      entry,
      withFields(entry.frontmatter, {
        type,
        status: "draft",
        reviewed: undefined,
        created: options.created,
        origin: options.origin,
      }),
    ),
  };
}

/** Approves an entry on the given date. Re-approving sets a new date. */
export function approve(entry: Entry, date: string): Transition {
  if (isArchived(entry)) return archivedRefusal(entry, "approve");
  return { ok: true, entry: rebuild(entry, withFields(entry.frontmatter, { status: "approved", reviewed: date })) };
}

/** Archives an entry, optionally naming a replacement on the same shelf. */
export function archive(entry: Entry, replacement?: Entry): Transition {
  if (isArchived(entry)) return refuse(`${qualified(entry)} is already archived`);
  if (replacement) {
    if (replacement.shelf !== entry.shelf) {
      return refuse(`the replacement must be on shelf ${JSON.stringify(entry.shelf)}`);
    }
    if (replacement.id === entry.id) return refuse("an entry cannot replace itself");
    if (isArchived(replacement)) return refuse(`the replacement ${qualified(replacement)} is archived`);
  }
  const changes: Record<string, FieldValue | undefined> = { status: "archived" };
  if (replacement) changes["replaced-by"] = replacement.id;
  return { ok: true, entry: rebuild(entry, withFields(entry.frontmatter, changes)) };
}

function stripSectionHeading(content: string, name: string): string {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const first = lines.findIndex((line) => line.trim() !== "");
  const heading = first >= 0 ? lines[first].match(/^\s*##\s+(.+?)\s*#*\s*$/) : null;
  const rest = heading && heading[1].trim() === name ? lines.slice(first + 1) : lines;
  return rest
    .join("\n")
    .replace(/^(?:[ \t]*\n)+/, "")
    .trimEnd();
}

/** Replaces the content of one section. The heading and the blank lines after the section stay. */
export function replaceSection(
  entry: Entry,
  name: string,
  content: string,
  options: { smallFix: boolean },
): Transition {
  if (isArchived(entry)) return archivedRefusal(entry, "edit");
  const range = sectionRanges(entry.body).find((item) => item.name === name);
  if (!range) return refuse(`unknown section for ${qualified(entry)}`);
  const lines = entry.body.split("\n");
  let end = range.end;
  while (end > range.start + 1 && lines[end - 1].trim() === "") end -= 1;
  const newContent = stripSectionHeading(content, name);
  const body = [
    ...lines.slice(0, range.start + 1),
    ...(newContent ? newContent.split("\n") : []),
    ...lines.slice(end),
  ].join("\n");
  const frontmatter = withFields(entry.frontmatter, { status: editedStatus(entry, options.smallFix) });
  return { ok: true, entry: rebuild(entry, frontmatter, body) };
}

/**
 * Replaces a whole entry. The type must stay the same. The status and review date
 * come from the current entry, not from the new text, so an edit cannot approve.
 */
export function applyEdit(entry: Entry, replacement: Entry, options: { smallFix: boolean }): Transition {
  if (isArchived(entry)) return archivedRefusal(entry, "edit");
  if (scalar(replacement.frontmatter, "type") !== scalar(entry.frontmatter, "type")) {
    return refuse(`edit cannot change the type of ${qualified(entry)}; use retype`);
  }
  const frontmatter = withFields(replacement.frontmatter, {
    status: editedStatus(entry, options.smallFix),
    reviewed: scalar(entry.frontmatter, "reviewed"),
    created: scalar(entry.frontmatter, "created"),
    origin: scalar(entry.frontmatter, "origin"),
  });
  return {
    ok: true,
    entry: rebuild({ ...replacement, shelf: entry.shelf, id: entry.id, file: entry.file }, frontmatter),
  };
}

export type RetypeOptions = {
  /** The meeting date, given only when the new type is `meeting`. */
  date?: string | undefined;
  /** IDs of the other entries on the shelf that name this entry in `contacts`. */
  namedBy?: string[];
};

/**
 * Gives an entry a new type and a new title and sections, as a draft. Fields that only
 * other types may have are dropped. A new meeting takes its date from the options. A
 * contact that other entries name keeps its type.
 */
export function retype(entry: Entry, type: EntryType, newBody: string, options: RetypeOptions = {}): Transition {
  if (isArchived(entry)) return archivedRefusal(entry, "retype");
  if (!ENTRY_TYPES.has(type)) return refuse(`invalid type ${JSON.stringify(type)}`);
  if (scalar(entry.frontmatter, "type") === type) return refuse(`${qualified(entry)} already has type ${type}`);
  const needsDate = TYPE_REQUIRED_FIELDS[type]?.includes("date") ?? false;
  if (options.date !== undefined && !needsDate) {
    return refuse(`--date is only allowed when retyping to ${TYPE_ONLY_FIELDS.date.join(" or ")}`);
  }
  if (needsDate && options.date === undefined) return refuse(`retype to ${type} needs --date <YYYY-MM-DD>`);
  const namedBy = options.namedBy ?? [];
  if (scalar(entry.frontmatter, "type") === "contact" && namedBy.length) {
    const names = namedBy.map((id) => `${entry.shelf}/${id}`);
    const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
    return refuse(`cannot retype ${qualified(entry)}: ${list} name${names.length > 1 ? "" : "s"} it in contacts`);
  }
  const text = newBody.replace(/\r\n/g, "\n").replace(/^(?:[ \t]*\n)+/, "");
  if (text.split("\n", 1)[0].trim() === "---") {
    return refuse("retype reads only the title and sections; leave out the frontmatter");
  }
  const leading = entry.body.match(/^\n*/)?.[0] ?? "";
  const body = `${leading}${text}${text.endsWith("\n") ? "" : "\n"}`;
  const changes: Record<string, FieldValue | undefined> = { type, status: "draft" };
  for (const [field, types] of Object.entries(TYPE_ONLY_FIELDS)) {
    if (!types.includes(type)) changes[field] = undefined;
  }
  if (options.date !== undefined) changes.date = options.date;
  return { ok: true, entry: rebuild(entry, withFields(entry.frontmatter, changes), body) };
}
