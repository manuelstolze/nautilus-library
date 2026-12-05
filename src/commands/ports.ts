import type { ShelfRegistry as ShelfRegistryState } from "../domain/shelf.ts";
import type { Entry } from "../domain/entry.ts";
import type { ShelfSnapshot } from "../domain/library.ts";
import type { LinkFact } from "../domain/validation.ts";

export type ResolvedShelfPath = {
  path: string;
  insideLibrary: boolean;
};

export interface ShelfRegistryPort {
  read(): ShelfRegistryState;
  register(name: string, path: string, makeDefault: boolean): { error?: string };
  resolvePath(path: string): ResolvedShelfPath;
  /** Whether a registered shelf path is the Library root or lies inside it. */
  insideRoot(path: string): boolean;
}

export interface LibraryStore {
  load(): ShelfSnapshot;
  linkTarget(entry: Entry, target: string): LinkFact;
  createEntriesFolder(): { created: boolean; error?: string };
  copyStarterTags(): { created: boolean; error?: string };
  /** The raw text of the shelf's tags.toml, or "" when the file is missing. An error means it cannot be read or parsed. */
  readTags(): { text: string; error?: string };
  /**
   * Writes an entry atomically: the old file stays whole until the new one replaces it.
   * With `create`, the write fails when the file already exists.
   */
  writeEntry(id: string, raw: string, options?: { create?: boolean }): { error?: string };
  /** Writes the shelf's tags.toml atomically. */
  writeTags(text: string): { error?: string };
}

export interface GitRepository {
  isRepository(): boolean;
  init(): { created: boolean; error?: string };
  /**
   * Stages and commits only this file, relative to the shelf, and leaves other changes alone.
   * When the commit fails, the file is unstaged again.
   */
  commit(relativeFile: string, message: string): { error?: string };
  /** Whether this file, relative to the shelf, differs from its last commit. */
  hasUncommittedChanges(relativeFile: string): boolean;
}

/** Text that a command reads, such as standard input. */
export interface Input {
  readStdin(): string;
}

export type ShelfAdapters = { store: LibraryStore; git: GitRepository };

export interface LibraryEnvironment {
  registry: ShelfRegistryPort;
  openShelf(name: string, path: string): ShelfAdapters;
  hasLegacyData(): boolean;
}
