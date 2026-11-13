import type { Entry } from "../domain/entry.ts";
import { scalar } from "../domain/entry.ts";
import { staleEntries } from "../domain/queries.ts";
import type { GitRepository, LibraryStore } from "./ports.ts";

export type ListResult = { entries: Entry[]; exitCode: number };

export function listEntries(
  dependencies: { store: LibraryStore; git: GitRepository },
  options: { status?: string; stale: boolean; months: number },
  referenceDate: Date,
): ListResult {
  let entries = [...dependencies.store.load().entries];
  if (options.status) entries = entries.filter((entry) => scalar(entry.frontmatter, "status") === options.status);
  if (options.stale) entries = staleEntries(entries, options.months, referenceDate);
  entries.sort((a, b) => a.id.localeCompare(b.id));
  return { entries, exitCode: 0 };
}
