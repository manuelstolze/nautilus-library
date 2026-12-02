export type EntryType =
  | "concept"
  | "how-to"
  | "spike"
  | "reference"
  | "troubleshooting"
  | "contact"
  | "meeting"
  | "snippet";
export type EntryStatus = "draft" | "approved" | "archived";
export type FieldValue = string | string[];
export type Frontmatter = Record<string, FieldValue>;
export type Section = { name: string; content: string };
export type Entry = {
  shelf: string;
  id: string;
  file: string;
  raw: string;
  frontmatterRaw: string;
  body: string;
  frontmatter: Frontmatter;
  title: string | null;
  sections: Section[];
};

export const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ENTRY_TYPES = new Set<EntryType>([
  "concept",
  "how-to",
  "spike",
  "reference",
  "troubleshooting",
  "contact",
  "meeting",
  "snippet",
]);
export const ENTRY_STATUSES = new Set<EntryStatus>(["draft", "approved", "archived"]);
export const LIST_FIELDS = new Set(["systems", "repositories", "externals", "tags", "contacts", "attendees"]);
export const ALLOWED_FIELDS = new Set([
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
  "contacts",
  "attendees",
  "date",
  "created",
  "origin",
]);
export const REQUIRED_FIELDS = ["type", "summary", "status"];
export const SECTIONS: Record<EntryType, string[]> = {
  concept: ["What it is", "How it works", "Related"],
  "how-to": ["Goal", "Prerequisites", "Steps", "Check"],
  spike: ["Question", "Answer", "Evidence", "Limits"],
  reference: ["Facts", "Source"],
  troubleshooting: ["Symptom", "Cause", "Fix"],
  contact: ["Role", "Reach", "Ask about"],
  meeting: ["Topics", "Decisions", "Actions"],
  snippet: ["Purpose", "Code", "Notes"],
};
/** Fields that only the listed types may have. Fields not named here are allowed on every type. */
export const TYPE_ONLY_FIELDS: Record<string, EntryType[]> = {
  date: ["meeting"],
  attendees: ["meeting"],
};
/** Fields a type requires in addition to `REQUIRED_FIELDS`. */
export const TYPE_REQUIRED_FIELDS: Partial<Record<EntryType, string[]>> = {
  meeting: ["date"],
};
/** Types whose entries record one date and never go stale. */
export const NEVER_STALE_TYPES: ReadonlySet<string> = new Set<EntryType>(["meeting"]);

export const TAGS_FILE = "tags.toml";

/** The file of an entry, relative to its shelf. */
export function entryFile(id: string): string {
  return `entries/${id}.md`;
}

export function checkIdForm(file: string, name: string, id: string, errors: string[]): void {
  if (!ID_PATTERN.test(id)) errors.push(`${file}: ${name} ${JSON.stringify(id)} is not lowercase kebab-case`);
}

export function scalar(frontmatter: Frontmatter, key: string): string | undefined {
  const value = frontmatter[key];
  return typeof value === "string" ? value : undefined;
}

export function stringList(frontmatter: Frontmatter, key: string): string[] {
  const value = frontmatter[key];
  return Array.isArray(value) ? value : [];
}

export function summaryOf(entry: Entry): Record<string, string | null> {
  return {
    id: entry.id,
    shelf: entry.shelf,
    type: scalar(entry.frontmatter, "type") ?? null,
    status: scalar(entry.frontmatter, "status") ?? null,
    summary: scalar(entry.frontmatter, "summary") ?? null,
    title: entry.title,
    created: scalar(entry.frontmatter, "created") ?? null,
    origin: scalar(entry.frontmatter, "origin") ?? null,
  };
}

export function compactEntry(entry: Entry): string {
  const item = summaryOf(entry);
  return `${item.shelf}/${item.id} · ${item.type ?? ""} · ${item.status ?? ""} · ${item.summary ?? ""}`;
}
