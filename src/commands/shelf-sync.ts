import type { LibraryError } from "../domain/errors.ts";
import { exitCodeOf } from "../domain/errors.ts";
import { noRemoteWarning } from "../domain/shelf.ts";
import type { LibraryEnvironment } from "./ports.ts";
import { unknownShelf } from "./load-shelves.ts";
import { syncShelf } from "./sync-shelves.ts";

export type ShelfSyncResult = {
  /** Each shelf that was synced, and whether its sync succeeded. */
  shelves: Array<{ name: string; synced: boolean }>;
  warnings: string[];
  error?: LibraryError;
  exitCode: number;
};

/**
 * Syncs the named shelf, or every shelf with a remote: fast-forwards from the remote,
 * then pushes. A failure only warns and keeps the local shelf as it is.
 */
export function syncShelves(environment: LibraryEnvironment, options: { name?: string | undefined }): ShelfSyncResult {
  const registry = environment.registry.read();
  if (options.name !== undefined && !registry.shelves.has(options.name)) {
    const error = unknownShelf(options.name, [...registry.shelves.keys()]);
    return { shelves: [], warnings: [], error, exitCode: exitCodeOf(error.code) };
  }
  const names = options.name === undefined ? [...registry.shelves.keys()] : [options.name];
  const shelves: ShelfSyncResult["shelves"] = [];
  const warnings: string[] = [];
  for (const name of names) {
    const { path, remote } = registry.shelves.get(name)!;
    if (remote === null) {
      warnings.push(noRemoteWarning(name));
      continue;
    }
    const failures = syncShelf(environment, name, environment.openShelf(name, path).git);
    shelves.push({ name, synced: failures.length === 0 });
    warnings.push(...failures);
  }
  return { shelves, warnings, exitCode: 0 };
}
