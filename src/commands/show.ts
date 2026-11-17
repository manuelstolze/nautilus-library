import type { Entry } from "../domain/entry.ts";
import type { LibraryEnvironment } from "./ports.ts";
import { resolveEntry } from "./resolve-entry.ts";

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
  const resolved = resolveEntry(environment, options.id, options.shelf);
  if (resolved.error !== undefined) return { warnings: resolved.warnings, error: resolved.error, exitCode: 2 };
  const { entry, warnings } = resolved;
  if (!options.section) return { entry, content: entry.body.trimStart(), warnings, exitCode: 0 };
  const section = entry.sections.find((item) => item.name === options.section);
  if (!section) {
    return {
      warnings,
      error: `unknown section for ${entry.shelf}/${entry.id}`,
      exitCode: 2,
    };
  }
  return { entry, content: section.content, section: section.name, warnings, exitCode: 0 };
}
