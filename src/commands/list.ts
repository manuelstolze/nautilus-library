import type { Entry } from "../domain/entry.ts";
import { scalar } from "../domain/entry.ts";
import { exitCodeOf, type LibraryError } from "../domain/errors.ts";
import { filterEntry, sortByCreated, staleEntries } from "../domain/queries.ts";
import { loadShelves } from "./load-shelves.ts";
import type { LibraryEnvironment } from "./ports.ts";

export type ListResult = { entries: Entry[]; warnings: string[]; error?: LibraryError; exitCode: number };

export function listEntries(
  environment: LibraryEnvironment,
  options: {
    status?: string | undefined;
    stale: boolean;
    months: number;
    shelf?: string | undefined;
    origin?: string | undefined;
    sort?: "created" | undefined;
  },
  referenceDate: Date,
): ListResult {
  const selection = loadShelves(environment, options.shelf, true, true);
  if (selection.error)
    return { entries: [], warnings: [], error: selection.error, exitCode: exitCodeOf(selection.error.code) };
  let entries = selection.shelves.flatMap(({ snapshot }) => snapshot.entries);
  if (options.status) entries = entries.filter((entry) => scalar(entry.frontmatter, "status") === options.status);
  if (options.origin) entries = entries.filter((entry) => filterEntry(entry, { origin: options.origin }));
  if (options.stale) entries = staleEntries(entries, options.months, referenceDate);
  if (options.sort === "created") entries = sortByCreated(entries);
  else entries.sort((a, b) => a.shelf.localeCompare(b.shelf) || a.id.localeCompare(b.id));
  return { entries, warnings: selection.warnings, exitCode: 0 };
}
