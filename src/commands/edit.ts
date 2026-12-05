import { commitMessage } from "../domain/commits.ts";
import { parseEntry } from "../domain/markdown.ts";
import { applyEdit, replaceSection } from "../domain/transitions.ts";
import type { Input, LibraryEnvironment } from "./ports.ts";
import { resolveEntry } from "./resolve-entry.ts";
import { readContent, refused, saveEntry, shelfProblem, stopped, type WriteResult } from "./write.ts";

/** Replaces a whole entry, or one section, from stdin, and commits it. */
export function editEntry(
  environment: LibraryEnvironment,
  input: Input,
  options: { id: string; shelf?: string | undefined; section?: string | undefined; smallFix: boolean },
): WriteResult {
  const resolved = resolveEntry(environment, options.id, options.shelf);
  if (resolved.error !== undefined) return stopped(resolved.error, resolved.warnings);
  const { entry, shelf, warnings } = resolved;
  const problem = shelfProblem(shelf);
  if (problem) return stopped(problem, warnings);
  const content = readContent(input, "edit");
  if (content.text === undefined) return stopped(content.error!, warnings);

  const about = { shelf: shelf.name, id: entry.id };
  let changed;
  if (options.section !== undefined) {
    changed = replaceSection(entry, options.section, content.text, { smallFix: options.smallFix });
  } else {
    const parseErrors: string[] = [];
    const replacement = parseEntry(shelf.name, entry.id, content.text, parseErrors);
    if (parseErrors.length) return refused(about, parseErrors, warnings, "invalid-entry");
    changed = applyEdit(entry, replacement, { smallFix: options.smallFix });
  }
  if (!changed.ok) return refused(about, [changed.refusal], warnings);
  const message = commitMessage(options.smallFix ? "small-fix" : "edit", entry.id);
  return saveEntry(environment, shelf, changed.entry, entry.raw, message, warnings);
}
