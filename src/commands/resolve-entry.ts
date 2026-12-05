import { LibraryIndex } from "../domain/library.ts";
import { ID_PATTERN, type Entry } from "../domain/entry.ts";
import { LibraryError } from "../domain/errors.ts";
import { isShelfName } from "../domain/shelf.ts";
import { loadShelves, type LoadedShelf } from "./load-shelves.ts";
import type { LibraryEnvironment } from "./ports.ts";

export type ResolvedEntry =
  | { entry: Entry; shelf: LoadedShelf; warnings: string[]; error?: undefined }
  | { entry?: undefined; shelf?: undefined; warnings: string[]; error: LibraryError };

/**
 * Finds one entry by a bare ID that exactly one shelf has, or by `<shelf>/<id>`.
 * A `read` syncs the due shelves first, as `loadShelves` does.
 */
export function resolveEntry(environment: LibraryEnvironment, id: string, shelf?: string, read = false): ResolvedEntry {
  const selection = loadShelves(environment, shelf, true, read);
  if (selection.error) return { warnings: [], error: selection.error };
  const entries = selection.shelves.flatMap(({ snapshot }) => snapshot.entries);
  const matches = new LibraryIndex(entries).resolve(id);
  if (!matches.length) {
    const parts = id.split("/");
    const safeId =
      parts.length === 1
        ? ID_PATTERN.test(parts[0])
        : parts.length === 2 && isShelfName(parts[0]) && ID_PATTERN.test(parts[1]);
    const error = safeId
      ? new LibraryError("entry-not-found", `unknown entry ID: ${id}`, { id })
      : new LibraryError("entry-not-found", "unknown entry ID");
    return { warnings: selection.warnings, error };
  }
  if (matches.length > 1) {
    const qualified = matches.map((entry) => `${entry.shelf}/${entry.id}`);
    const message = `ambiguous entry ID ${JSON.stringify(id)}; use one of: ${qualified.join(", ")}`;
    return {
      warnings: selection.warnings,
      error: new LibraryError("ambiguous-entry", message, { matches: qualified }),
    };
  }
  const entry = matches[0];
  const loaded = selection.shelves.find((item) => item.name === entry.shelf)!;
  return { entry, shelf: loaded, warnings: selection.warnings };
}
