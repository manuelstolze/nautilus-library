import { exitCodeOf } from "../domain/errors.ts";
import { remoteProblem } from "../domain/shelf.ts";
import type { LibraryEnvironment } from "./ports.ts";
import { shelfFailure, type ShelfResult } from "./shelf-result.ts";
import { unknownShelf } from "./load-shelves.ts";

/** Records or replaces a registered shelf's remote and sets it as the shelf repository's `origin`. */
export function setShelfRemote(environment: LibraryEnvironment, options: { name: string; url: string }): ShelfResult {
  const badRemote = remoteProblem(options.url);
  if (badRemote) return shelfFailure(options.name, "usage", badRemote);
  const registry = environment.registry.read();
  const registration = registry.shelves.get(options.name);
  if (!registration) {
    const error = unknownShelf(options.name, [...registry.shelves.keys()]);
    return {
      shelf: options.name,
      created: [],
      alreadyRegistered: false,
      warnings: [],
      error,
      exitCode: exitCodeOf(error.code),
    };
  }
  const { git } = environment.openShelf(options.name, registration.path);
  if (!git.isRepository()) {
    return shelfFailure(options.name, "external", `${options.name}: shelf is missing or is not a Git repository`);
  }
  const connected = git.setRemote(options.url);
  if (connected.error) return shelfFailure(options.name, "external", connected.error);
  const recorded = environment.registry.setRemote(options.name, options.url);
  if (recorded.error) return shelfFailure(options.name, "external", recorded.error);
  return { shelf: options.name, created: [], alreadyRegistered: true, warnings: [], exitCode: 0 };
}
