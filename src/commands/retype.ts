import { commitMessage } from "../domain/commits.ts";
import type { EntryType } from "../domain/entry.ts";
import { filterEntry } from "../domain/queries.ts";
import { retype } from "../domain/transitions.ts";
import type { Input, LibraryEnvironment } from "./ports.ts";
import { resolveEntry } from "./resolve-entry.ts";
import { readContent, refused, saveEntry, shelfProblem, stopped, type WriteResult } from "./write.ts";

/** Gives an entry a new type with a new title and sections from stdin, as a draft, and commits it. */
export function retypeEntry(
  environment: LibraryEnvironment,
  input: Input,
  options: { id: string; type: EntryType; date?: string | undefined; shelf?: string | undefined },
): WriteResult {
  const resolved = resolveEntry(environment, options.id, options.shelf);
  if (resolved.error !== undefined) return stopped(resolved.error, resolved.warnings);
  const { entry, shelf, warnings } = resolved;
  const problem = shelfProblem(shelf);
  if (problem) return stopped(problem, warnings);
  const content = readContent(input, "retype");
  if (content.text === undefined) return stopped(content.error!, warnings);

  const namedBy = shelf.snapshot.entries
    .filter((item) => item.id !== entry.id && filterEntry(item, { contact: entry.id }))
    .map((item) => item.id)
    .sort();
  const changed = retype(entry, options.type, content.text, { date: options.date, namedBy });
  if (!changed.ok) return refused({ shelf: shelf.name, id: entry.id }, [changed.refusal], warnings);
  return saveEntry(
    environment,
    shelf,
    changed.entry,
    entry.raw,
    commitMessage("retype", entry.id, options.type),
    warnings,
  );
}
