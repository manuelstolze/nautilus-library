import { commitMessage } from "../domain/commits.ts";
import { approve } from "../domain/transitions.ts";
import type { LibraryEnvironment } from "./ports.ts";
import { resolveEntry } from "./resolve-entry.ts";
import { refused, saveEntry, shelfProblem, stopped, type WriteResult } from "./write.ts";

/** The local calendar date, which is "today" for the owner. */
function localDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Approves an entry with the given date as its review date, and commits it.
 * Only the owner approves; the caller confirms that before running this command.
 */
export function approveEntry(
  environment: LibraryEnvironment,
  options: { id: string; shelf?: string | undefined },
  referenceDate: Date,
): WriteResult {
  const resolved = resolveEntry(environment, options.id, options.shelf);
  if (resolved.error !== undefined) return stopped(resolved.error, resolved.warnings);
  const { entry, shelf, warnings } = resolved;
  const problem = shelfProblem(shelf);
  if (problem) return stopped(problem, warnings);

  const changed = approve(entry, localDate(referenceDate));
  if (!changed.ok) return refused({ shelf: shelf.name, id: entry.id }, [changed.refusal], warnings);
  return saveEntry(environment, shelf, changed.entry, entry.raw, commitMessage("approve", entry.id), warnings);
}
