import type { Entry } from "../domain/entry.ts";
import { LibraryError, exitCodeOf } from "../domain/errors.ts";
import type { LibraryEnvironment } from "./ports.ts";
import { resolveEntry } from "./resolve-entry.ts";

export type ShowResult = {
  entry?: Entry;
  content?: string;
  section?: string;
  warnings: string[];
  error?: LibraryError;
  exitCode: number;
};

export function showEntry(
  environment: LibraryEnvironment,
  options: { id: string; section?: string | undefined; shelf?: string | undefined },
): ShowResult {
  const resolved = resolveEntry(environment, options.id, options.shelf, true);
  if (resolved.error !== undefined) {
    return { warnings: resolved.warnings, error: resolved.error, exitCode: exitCodeOf(resolved.error.code) };
  }
  const { entry, warnings } = resolved;
  if (!options.section) return { entry, content: entry.body.trimStart(), warnings, exitCode: 0 };
  const section = entry.sections.find((item) => item.name === options.section);
  if (!section) {
    const error = new LibraryError("not-found", `unknown section for ${entry.shelf}/${entry.id}`, {
      shelf: entry.shelf,
      id: entry.id,
    });
    return { warnings, error, exitCode: exitCodeOf(error.code) };
  }
  return { entry, content: section.content, section: section.name, warnings, exitCode: 0 };
}
