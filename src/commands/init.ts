import { LibraryError, exitCodeOf } from "../domain/errors.ts";
import { isShelfName, validateShelfRegistration } from "../domain/shelf.ts";
import type { LibraryEnvironment } from "./ports.ts";

/** The created items, and an error when the shelf could not be registered. */
export type InitResult = {
  shelf: string;
  created: string[];
  error?: LibraryError;
  exitCode: number;
  alreadyRegistered: boolean;
};

export function initializeShelf(
  environment: LibraryEnvironment,
  options: { name: string; path?: string; makeDefault: boolean },
): InitResult {
  const created: string[] = [];
  const failed = (code: "usage" | "refused" | "external", message: string, alreadyRegistered = false): InitResult => {
    const details = { ...(isShelfName(options.name) ? { shelf: options.name } : {}), created: [...created] };
    const error = new LibraryError(code, message, details);
    return { shelf: options.name, created, error, exitCode: exitCodeOf(code), alreadyRegistered };
  };
  const registry = environment.registry.read();
  const resolved = environment.registry.resolvePath(options.path, options.name);
  const invalid = validateShelfRegistration(options.name, resolved.path, registry, {
    insideLibrary: resolved.insideLibrary,
    insideLocal: resolved.insideLocal,
  });
  if (invalid) return failed(isShelfName(options.name) ? "refused" : "usage", invalid);

  const alreadyRegistered = registry.shelves.get(options.name) === resolved.path;
  const { store, git } = environment.openShelf(options.name, resolved.path);
  const wasRepository = git.isRepository();
  if (!wasRepository) {
    const result = git.init();
    if (result.error) return failed("external", result.error, alreadyRegistered);
    if (result.created) created.push(`Git repository for shelf ${JSON.stringify(options.name)}`);

    const entries = store.createEntriesFolder();
    if (entries.error) return failed("external", entries.error, alreadyRegistered);
    if (entries.created) created.push(`entries folder on shelf ${JSON.stringify(options.name)}`);

    const tags = store.copyStarterTags();
    if (tags.error) return failed("external", tags.error, alreadyRegistered);
    if (tags.created) created.push(`starter tags for shelf ${JSON.stringify(options.name)}`);
  }

  const registration = environment.registry.register(options.name, resolved.path, options.makeDefault);
  if (registration.error) return failed("external", registration.error, alreadyRegistered);
  return { shelf: options.name, created, exitCode: 0, alreadyRegistered };
}
