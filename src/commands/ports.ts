import type { Entry } from "../domain/entry.ts";
import type { Snapshot } from "../domain/library.ts";
import type { LinkFact } from "../domain/validation.ts";

export interface LibraryStore {
  load(): Snapshot;
  linkTarget(entry: Entry, target: string): LinkFact;
  createEntriesFolder(): { created: boolean; error?: string };
  copyStarterTags(): { created: boolean; error?: string };
}

export interface GitRepository {
  isRepository(): boolean;
  init(): { created: boolean; error?: string };
}
