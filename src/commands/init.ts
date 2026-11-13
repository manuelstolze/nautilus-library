import type { GitRepository, LibraryStore } from "./ports.ts";

export type InitResult = { created: string[]; errors: string[]; exitCode: number };

export function initializeLibrary(
  dependencies: { store: LibraryStore; git: GitRepository },
): InitResult {
  const created: string[] = [];
  const errors: string[] = [];
  if (!dependencies.git.isRepository()) {
    const result = dependencies.git.init();
    if (result.error) errors.push(result.error);
    else if (result.created) created.push("data/.git");
  }
  if (errors.length) return { created, errors, exitCode: 1 };

  const entries = dependencies.store.createEntriesFolder();
  if (entries.error) errors.push(entries.error);
  else if (entries.created) created.push("data/entries/");
  if (errors.length) return { created, errors, exitCode: 1 };

  const tags = dependencies.store.copyStarterTags();
  if (tags.error) errors.push(tags.error);
  else if (tags.created) created.push("data/tags.toml");
  return { created, errors, exitCode: errors.length ? 1 : 0 };
}
