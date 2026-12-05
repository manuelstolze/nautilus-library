import type { Entry } from "../domain/entry.ts";
import { exitCodeOf, type LibraryError } from "../domain/errors.ts";
import { filterEntry } from "../domain/queries.ts";
import { loadShelves } from "./load-shelves.ts";
import type { LibraryEnvironment } from "./ports.ts";

export type FindResult = { entries: Entry[]; warnings: string[]; error?: LibraryError; exitCode: number };

export function findEntries(
  environment: LibraryEnvironment,
  options: {
    all: boolean;
    text?: string | undefined;
    type?: string | undefined;
    system?: string | undefined;
    repo?: string | undefined;
    external?: string | undefined;
    tag?: string | undefined;
    status?: string | undefined;
    contact?: string | undefined;
    shelf?: string | undefined;
  },
): FindResult {
  const selection = loadShelves(environment, options.shelf, true, true);
  if (selection.error)
    return { entries: [], warnings: [], error: selection.error, exitCode: exitCodeOf(selection.error.code) };
  const entries = selection.shelves
    .flatMap(({ snapshot }) => snapshot.entries)
    .filter((entry) => filterEntry(entry, { ...options, command: "find" }))
    .sort((a, b) => a.shelf.localeCompare(b.shelf) || a.id.localeCompare(b.id));
  return { entries, warnings: selection.warnings, exitCode: 0 };
}
