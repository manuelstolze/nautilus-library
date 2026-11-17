import { LibraryIndex } from "../domain/library.ts";
import type { Entry } from "../domain/entry.ts";
import { loadShelves } from "./load-shelves.ts";
import type { LibraryEnvironment } from "./ports.ts";

export type ShowResult = {
  entry?: Entry;
  content?: string;
  section?: string;
  warnings: string[];
  error?: string;
  exitCode: number;
};

export function showEntry(
  environment: LibraryEnvironment,
  options: { id: string; section?: string; shelf?: string },
): ShowResult {
  const selection = loadShelves(environment, options.shelf, true);
  if (selection.error) return { warnings: [], error: selection.error, exitCode: 2 };
  const entries = selection.shelves.flatMap(({ snapshot }) => snapshot.entries);
  const matches = new LibraryIndex(entries).resolve(options.id);
  if (!matches.length) {
    return { warnings: selection.warnings, error: `unknown entry ID: ${options.id}`, exitCode: 2 };
  }
  if (matches.length > 1) {
    const qualified = matches.map((entry) => `${entry.shelf}/${entry.id}`).join(", ");
    return {
      warnings: selection.warnings,
      error: `ambiguous entry ID ${JSON.stringify(options.id)}; use one of: ${qualified}`,
      exitCode: 2,
    };
  }

  const entry = matches[0];
  if (!options.section) return { entry, content: entry.body.trimStart(), warnings: selection.warnings, exitCode: 0 };
  const section = entry.sections.find((item) => item.name === options.section);
  if (!section) {
    return {
      warnings: selection.warnings,
      error: `unknown section ${JSON.stringify(options.section)} for ${entry.shelf}/${entry.id}`,
      exitCode: 2,
    };
  }
  return { entry, content: section.content, section: section.name, warnings: selection.warnings, exitCode: 0 };
}
