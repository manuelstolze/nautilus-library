import type { ShelfRegistry as ShelfRegistryState } from "../domain/shelf.ts";
import type { Entry } from "../domain/entry.ts";
import type { ShelfSnapshot } from "../domain/library.ts";
import type { LinkFact } from "../domain/validation.ts";

export type ResolvedShelfPath = {
  path: string;
  insideLibrary: boolean;
};

export interface ShelfRegistryPort {
  /** Where the registry is kept, for the owner: the migration warning names it. */
  readonly location: string;
  /** The registered shelves. A missing registry has none; an invalid one throws an `external` error. */
  read(): ShelfRegistryState;
  /** Registers a shelf with its remote, or replaces its registration. */
  register(name: string, path: string, remote: string | null): { error?: string };
  /** Records or replaces the remote of a registered shelf. */
  setRemote(name: string, url: string): { error?: string };
  /**
   * Copies the Library 1.x registry into the new one when only the old one exists.
   * Returns whether it migrated; after that, the old registry is never read again.
   */
  migrateFromLegacy(): boolean;
  resolvePath(path: string): ResolvedShelfPath;
  /** Whether a registered shelf path is the Library root or lies inside it. */
  insideRoot(path: string): boolean;
}

export interface LibraryStore {
  load(): ShelfSnapshot;
  linkTarget(entry: Entry, target: string): LinkFact;
  createEntriesFolder(): { created: boolean; error?: string };
  copyStarterTags(): { created: boolean; error?: string };
  removeStarterTags(): { error?: string };
  removeEntriesFolder(): { error?: string };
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
  removeRepository(): { error?: string };
  /**
   * Stages and commits only this file, relative to the shelf, and leaves other changes alone.
   * When the commit fails, the file is unstaged again.
   */
  commit(relativeFile: string, message: string): { error?: string };
  /** Whether this file, relative to the shelf, differs from its last commit. */
  hasUncommittedChanges(relativeFile: string): boolean;
  /** Sets the remote as the repository's `origin`, adding or replacing it. */
  setRemote(url: string): { error?: string };
  /**
   * Gets `origin`'s commits and fast-forwards the current branch to them. It never merges
   * or rebases: a branch that has diverged returns an error and stays as it is.
   */
  fetchFastForward(): { error?: string };
  /** Pushes the current branch to `origin`, never with force. */
  push(): { error?: string };
  /** Clones the remote into the shelf path. A path that is not empty is left alone and returns `notEmpty`. */
  clone(url: string): { error?: string; notEmpty?: boolean };
}

/** When each shelf last tried to sync, in milliseconds since the epoch, kept on this machine. */
export interface SyncStatePort {
  lastAttempt(name: string): number | undefined;
  record(name: string, time: number): void;
}

/** The current time, in milliseconds since the epoch. */
export interface Clock {
  now(): number;
}

/** Text that a command reads, such as standard input. */
export interface Input {
  readStdin(): string;
}

export type ShelfAdapters = { store: LibraryStore; git: GitRepository };

export interface LibraryEnvironment {
  registry: ShelfRegistryPort;
  syncState: SyncStatePort;
  clock: Clock;
  /** How long a read waits before it syncs a shelf again; 0 syncs on every read. */
  syncIntervalMs: number;
  openShelf(name: string, path: string): ShelfAdapters;
}
