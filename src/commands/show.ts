import { LibraryIndex } from "../domain/library.ts";
import type { Entry } from "../domain/entry.ts";
import type { GitRepository, LibraryStore } from "./ports.ts";

export type ShowResult = {
  entry?: Entry;
  content?: string;
  section?: string;
  error?: string;
  exitCode: number;
};

export function showEntry(
  dependencies: { store: LibraryStore; git: GitRepository },
  options: { id: string; section?: string },
): ShowResult {
  const index = new LibraryIndex(dependencies.store.load().entries);
  const entry = index.get(options.id);
  if (!entry) return { error: `unknown entry ID: ${options.id}`, exitCode: 2 };
  if (!options.section) return { entry, content: entry.body.trimStart(), exitCode: 0 };
  const section = entry.sections.find((item) => item.name === options.section);
  if (!section) return { error: `unknown section ${JSON.stringify(options.section)} for ${entry.id}`, exitCode: 2 };
  return { entry, content: section.content, section: section.name, exitCode: 0 };
}
