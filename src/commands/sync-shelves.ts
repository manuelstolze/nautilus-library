import { isSyncDue, noRemoteWarning } from "../domain/shelf.ts";
import type { GitRepository, LibraryEnvironment } from "./ports.ts";

/** A registered shelf that a command is about to use. */
export type SyncTarget = { name: string; remote: string | null; git: GitRepository };

/**
 * Syncs one shelf with its remote: fast-forwards from it, then pushes local commits.
 * It records the attempt, never merges or pushes with force, and turns every failure
 * into a warning, so the local data stays as it is.
 */
export function syncShelf(environment: LibraryEnvironment, name: string, git: GitRepository): string[] {
  environment.syncState.record(name, environment.clock.now());
  const pulled = git.fetchFastForward();
  if (pulled.error) return [`${name}: sync failed; the local shelf is kept as it is: ${pulled.error}`];
  const pushed = git.push();
  if (pushed.error) return [`${name}: sync failed; the local shelf is kept as it is: ${pushed.error}`];
  return [];
}

/**
 * Before a read: syncs each shelf that has a remote and whose last sync attempt is
 * older than the interval, and warns for each shelf without a remote.
 */
export function syncDueShelves(environment: LibraryEnvironment, shelves: SyncTarget[]): string[] {
  const now = environment.clock.now();
  return shelves.flatMap(({ name, remote, git }) => {
    if (remote === null) return [noRemoteWarning(name)];
    if (!isSyncDue(environment.syncState.lastAttempt(name), now, environment.syncIntervalMs)) return [];
    if (!git.isRepository()) return [];
    return syncShelf(environment, name, git);
  });
}

/** After a write's commit: syncs only the shelf it changed, or warns when that shelf has no remote. */
export function syncAfterWrite(environment: LibraryEnvironment, shelf: SyncTarget): string[] {
  if (shelf.remote === null) return [noRemoteWarning(shelf.name)];
  return syncShelf(environment, shelf.name, shelf.git);
}
