import { NEVER_STALE_TYPES, scalar, stringList, type Entry } from "./entry.ts";
import { validDate } from "./validation.ts";

export type EntryFilter = {
  command?: string;
  all?: boolean;
  text?: string | undefined;
  type?: string | undefined;
  system?: string | undefined;
  repo?: string | undefined;
  external?: string | undefined;
  tag?: string | undefined;
  status?: string | undefined;
  contact?: string | undefined;
  origin?: string | undefined;
};

export function filterEntry(entry: Entry, options: EntryFilter): boolean {
  const status = scalar(entry.frontmatter, "status");
  const hidesArchived = options.command === "find" && !options.all && options.status !== "archived";
  if (hidesArchived && status === "archived") return false;
  if (options.type && scalar(entry.frontmatter, "type") !== options.type) return false;
  if (options.system && !stringList(entry.frontmatter, "systems").includes(options.system)) return false;
  if (options.repo && !stringList(entry.frontmatter, "repositories").includes(options.repo)) return false;
  if (options.external && !stringList(entry.frontmatter, "externals").includes(options.external)) return false;
  if (options.tag && !stringList(entry.frontmatter, "tags").includes(options.tag)) return false;
  if (options.contact && !stringList(entry.frontmatter, "contacts").includes(options.contact)) return false;
  if (options.origin && scalar(entry.frontmatter, "origin") !== options.origin) return false;
  if (options.status && status !== options.status) return false;
  if (options.text) {
    const words = options.text.toLowerCase().split(/\s+/).filter(Boolean);
    const searchable = [entry.id, entry.title ?? "", scalar(entry.frontmatter, "summary") ?? ""]
      .join(" ")
      .toLowerCase();
    if (!words.every((word) => searchable.includes(word))) return false;
  }
  return true;
}

/** Sorts entries without a creation date first, then by date and qualified ID. */
export function sortByCreated(entries: readonly Entry[]): Entry[] {
  return [...entries].sort((a, b) => {
    const aCreated = scalar(a.frontmatter, "created");
    const bCreated = scalar(b.frontmatter, "created");
    if (aCreated === undefined && bCreated !== undefined) return -1;
    if (aCreated !== undefined && bCreated === undefined) return 1;
    return (aCreated ?? "").localeCompare(bCreated ?? "") || `${a.shelf}/${a.id}`.localeCompare(`${b.shelf}/${b.id}`);
  });
}

export function subtractMonths(date: Date, months: number): string {
  const year = date.getUTCFullYear();
  const monthIndex = date.getUTCMonth() - months;
  const targetYear = year + Math.floor(monthIndex / 12);
  const targetMonth = ((monthIndex % 12) + 12) % 12;
  const day = date.getUTCDate();
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

/** Returns the approved entries reviewed before the cutoff, leaving out types that never go stale. */
export function staleEntries(entries: Entry[], months: number, referenceDate: Date): Entry[] {
  const cutoff = subtractMonths(referenceDate, months);
  return entries.filter((entry) => {
    if (scalar(entry.frontmatter, "status") !== "approved") return false;
    if (NEVER_STALE_TYPES.has(scalar(entry.frontmatter, "type") ?? "")) return false;
    const reviewed = scalar(entry.frontmatter, "reviewed");
    return Boolean(reviewed && validDate(reviewed) && reviewed < cutoff);
  });
}
