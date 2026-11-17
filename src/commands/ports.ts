import type { ShelfRegistry as ShelfRegistryState } from "../domain/shelf.ts";
import type { Entry } from "../domain/entry.ts";
import type { ShelfSnapshot } from "../domain/library.ts";
import type { LinkFact } from "../domain/validation.ts";

export type ResolvedShelfPath = {
  path: string;
  insideLibrary: boolean;
  insideLocal: boolean;
};

export interface ShelfRegistryPort {
  read(): ShelfRegistryState;
  register(name: string, path: string, makeDefault: boolean): { error?: string };
  resolvePath(path?: string, name?: string): ResolvedShelfPath;
}

export interface LibraryStore {
  load(): ShelfSnapshot;
  linkTarget(entry: Entry, target: string): LinkFact;
  createEntriesFolder(): { created: boolean; error?: string };
  copyStarterTags(): { created: boolean; error?: string };
}

export interface GitRepository {
  isRepository(): boolean;
  init(): { created: boolean; error?: string };
}

export type ShelfAdapters = { store: LibraryStore; git: GitRepository };

export interface LibraryEnvironment {
  registry: ShelfRegistryPort;
  openShelf(name: string, path: string): ShelfAdapters;
  hasLegacyData(): boolean;
}
