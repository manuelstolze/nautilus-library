import type { LibraryError } from "../domain/errors.ts";
import { exitCodeOf } from "../domain/errors.ts";
import { loadShelves } from "./load-shelves.ts";
import type { LibraryEnvironment } from "./ports.ts";

export type ShelfInfo = {
  name: string;
  /**
   * The shelf's registered path, for the owner. Only the text output shows it;
   * the JSON output never carries a path (ADR 0006).
   */
  path: string;
  entries: number;
  status: "ok" | "missing" | "not a Git repository";
  /** Whether the shelf has a remote that the Library keeps in sync. */
  has_remote: boolean;
  /** Whether the shelf's registered path is the Library root or lies inside it; the shelf stays usable. */
  inside_library_root: boolean;
};

export type ShelfListResult = { shelves: ShelfInfo[]; warnings: string[]; error?: LibraryError; exitCode: number };

/** Lists every registered shelf. As a read, it syncs the shelves that are due first. */
export function listShelves(environment: LibraryEnvironment): ShelfListResult {
  const selection = loadShelves(environment, undefined, false, true);
  if (selection.error)
    return { shelves: [], warnings: [], error: selection.error, exitCode: exitCodeOf(selection.error.code) };
  const shelves = selection.shelves.map(({ name, path, remote, snapshot }): ShelfInfo => ({
    name,
    path,
    entries: snapshot.entries.length,
    status: snapshot.status === "not-git" ? "not a Git repository" : snapshot.status,
    has_remote: remote !== null,
    inside_library_root: environment.registry.insideRoot(path),
  }));
  return { shelves, warnings: selection.warnings, exitCode: 0 };
}
