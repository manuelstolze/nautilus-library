import { commitMessage } from "../domain/commits.ts";
import { approve } from "../domain/transitions.ts";
import type { LibraryEnvironment } from "./ports.ts";
import { resolveEntry } from "./resolve-entry.ts";
import { refused, saveEntry, shelfProblem, stopped, type WriteResult } from "./write.ts";

/**
 * Approves an entry with the given date as its review date, and commits it.
 * Only the owner approves; the caller confirms that before running this command.
 */
export function approveEntry(
  environment: LibraryEnvironment,
  options: { id: string; shelf?: string },
  referenceDate: Date,
): WriteResult {
  const resolved = resolveEntry(environment, options.id, options.shelf);
  if (resolved.error !== undefined) return stopped(resolved.error, resolved.warnings);
  const { entry, shelf, warnings } = resolved;
  const problem = shelfProblem(shelf);
  if (problem) return stopped(problem, warnings);

  const changed = approve(entry, referenceDate.toISOString().slice(0, 10));
  if (!changed.ok) return refused({ shelf: shelf.name, id: entry.id }, [changed.refusal], warnings);
  return saveEntry(shelf, changed.entry, entry.raw, commitMessage("approve", entry.id), warnings);
}
