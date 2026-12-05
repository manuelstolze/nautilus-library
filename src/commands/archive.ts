import { commitMessage } from "../domain/commits.ts";
import { LibraryIndex } from "../domain/library.ts";
import { archive } from "../domain/transitions.ts";
import type { LibraryEnvironment } from "./ports.ts";
import { resolveEntry } from "./resolve-entry.ts";
import { refused, saveEntry, shelfProblem, stopped, type WriteResult } from "./write.ts";

/** Archives an entry, optionally naming its replacement on the same shelf, and commits it. */
export function archiveEntry(
  environment: LibraryEnvironment,
  options: { id: string; shelf?: string | undefined; replacedBy?: string | undefined },
): WriteResult {
  const resolved = resolveEntry(environment, options.id, options.shelf);
  if (resolved.error !== undefined) return stopped(resolved.error, resolved.warnings);
  const { entry, shelf, warnings } = resolved;
  const problem = shelfProblem(shelf);
  if (problem) return stopped(problem, warnings);
  const about = { shelf: shelf.name, id: entry.id };

  let replacement;
  if (options.replacedBy !== undefined) {
    [replacement] = new LibraryIndex(shelf.snapshot.entries).resolve(options.replacedBy);
    if (!replacement) {
      return refused(about, [`the replacement is not an entry on shelf ${JSON.stringify(shelf.name)}`], warnings);
    }
  }

  const changed = archive(entry, replacement);
  if (!changed.ok) return refused(about, [changed.refusal], warnings);
  return saveEntry(environment, shelf, changed.entry, entry.raw, commitMessage("archive", entry.id), warnings);
}
