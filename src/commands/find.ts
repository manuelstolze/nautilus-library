import type { Entry } from "../domain/entry.ts";
import { filterEntry } from "../domain/queries.ts";
import type { GitRepository, LibraryStore } from "./ports.ts";

export type FindResult = { entries: Entry[]; exitCode: number };

export function findEntries(
  dependencies: { store: LibraryStore; git: GitRepository },
  options: { all: boolean; text?: string; type?: string; system?: string; repo?: string; external?: string; tag?: string; status?: string },
): FindResult {
  const entries = dependencies.store.load().entries
    .filter((entry) => filterEntry(entry, { ...options, command: "find" }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return { entries, exitCode: 0 };
}
