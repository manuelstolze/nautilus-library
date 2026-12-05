import { isShelfName, remoteProblem, validateShelfRegistration } from "../domain/shelf.ts";
import type { LibraryEnvironment } from "./ports.ts";
import { shelfFailure, type ShelfResult } from "./shelf-result.ts";

/** Clones a shelf's remote into a path that is missing or empty, and registers the shelf with that remote. */
export function cloneShelf(
  environment: LibraryEnvironment,
  options: { name: string; path: string; remote: string },
): ShelfResult {
  const badRemote = remoteProblem(options.remote);
  if (badRemote) return shelfFailure(options.name, "usage", badRemote);
  const registry = environment.registry.read();
  const resolved = environment.registry.resolvePath(options.path);
  const invalid = validateShelfRegistration(options.name, resolved.path, registry, {
    insideLibrary: resolved.insideLibrary,
  });
  if (invalid) return shelfFailure(options.name, isShelfName(options.name) ? "refused" : "usage", invalid);

  const { git } = environment.openShelf(options.name, resolved.path);
  const cloned = git.clone(options.remote);
  if (cloned.notEmpty) {
    return shelfFailure(
      options.name,
      "refused",
      `the path for shelf ${JSON.stringify(options.name)} is not empty; clone into a new or empty folder`,
    );
  }
  if (cloned.error) return shelfFailure(options.name, "external", cloned.error);
  const created = [`clone of shelf ${JSON.stringify(options.name)}`];
  const registration = environment.registry.register(options.name, resolved.path, options.remote);
  if (registration.error) return shelfFailure(options.name, "external", registration.error, created);
  environment.syncState.record(options.name, environment.clock.now());
  return { shelf: options.name, created, alreadyRegistered: false, warnings: [], exitCode: 0 };
}
