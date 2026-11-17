import { validateShelfRegistration } from "../domain/shelf.ts";
import type { LibraryEnvironment } from "./ports.ts";

export type InitResult = {
  shelf: string;
  created: string[];
  errors: string[];
  exitCode: number;
  alreadyRegistered: boolean;
};

export function initializeShelf(
  environment: LibraryEnvironment,
  options: { name: string; path?: string; makeDefault: boolean },
): InitResult {
  const errors: string[] = [];
  const created: string[] = [];
  const registry = environment.registry.read();
  const resolved = environment.registry.resolvePath(options.path, options.name);
  const invalid = validateShelfRegistration(options.name, resolved.path, registry, {
    insideLibrary: resolved.insideLibrary,
    insideLocal: resolved.insideLocal,
  });
  if (invalid) {
    return { shelf: options.name, created, errors: [invalid], exitCode: 2, alreadyRegistered: false };
  }

  const alreadyRegistered = registry.shelves.get(options.name) === resolved.path;
  const { store, git } = environment.openShelf(options.name, resolved.path);
  const wasRepository = git.isRepository();
  if (!wasRepository) {
    const result = git.init();
    if (result.error) errors.push(result.error);
    else if (result.created) created.push(`Git repository for shelf ${JSON.stringify(options.name)}`);
    if (errors.length) return { shelf: options.name, created, errors, exitCode: 1, alreadyRegistered };

    const entries = store.createEntriesFolder();
    if (entries.error) errors.push(entries.error);
    else if (entries.created) created.push(`entries folder on shelf ${JSON.stringify(options.name)}`);
    if (errors.length) return { shelf: options.name, created, errors, exitCode: 1, alreadyRegistered };

    const tags = store.copyStarterTags();
    if (tags.error) errors.push(tags.error);
    else if (tags.created) created.push(`starter tags for shelf ${JSON.stringify(options.name)}`);
    if (errors.length) return { shelf: options.name, created, errors, exitCode: 1, alreadyRegistered };
  }

  const registration = environment.registry.register(options.name, resolved.path, options.makeDefault);
  if (registration.error) errors.push(registration.error);
  return {
    shelf: options.name,
    created,
    errors,
    exitCode: errors.length ? 1 : 0,
    alreadyRegistered,
  };
}
