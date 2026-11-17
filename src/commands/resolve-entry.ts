import { LibraryIndex } from "../domain/library.ts";
import { ID_PATTERN, type Entry } from "../domain/entry.ts";
import { isShelfName } from "../domain/shelf.ts";
import { loadShelves, type LoadedShelf } from "./load-shelves.ts";
import type { LibraryEnvironment } from "./ports.ts";

export type ResolvedEntry =
  | { entry: Entry; shelf: LoadedShelf; warnings: string[]; error?: undefined }
  | { entry?: undefined; shelf?: undefined; warnings: string[]; error: string };

/** Finds one entry by a bare ID that exactly one shelf has, or by `<shelf>/<id>`. */
export function resolveEntry(environment: LibraryEnvironment, id: string, shelf?: string): ResolvedEntry {
  const selection = loadShelves(environment, shelf, true);
  if (selection.error) return { warnings: [], error: selection.error };
  const entries = selection.shelves.flatMap(({ snapshot }) => snapshot.entries);
  const matches = new LibraryIndex(entries).resolve(id);
  if (!matches.length) {
    const parts = id.split("/");
    const safeId = parts.length === 1
      ? ID_PATTERN.test(parts[0])
      : parts.length === 2 && isShelfName(parts[0]) && ID_PATTERN.test(parts[1]);
    return { warnings: selection.warnings, error: safeId ? `unknown entry ID: ${id}` : "unknown entry ID" };
  }
  if (matches.length > 1) {
    const qualified = matches.map((entry) => `${entry.shelf}/${entry.id}`).join(", ");
    return { warnings: selection.warnings, error: `ambiguous entry ID ${JSON.stringify(id)}; use one of: ${qualified}` };
  }
  const entry = matches[0];
  const loaded = selection.shelves.find((item) => item.name === entry.shelf)!;
  return { entry, shelf: loaded, warnings: selection.warnings };
}
