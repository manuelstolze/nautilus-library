import { commitMessage } from "../domain/commits.ts";
import type { EntryType } from "../domain/entry.ts";
import { parseEntry } from "../domain/markdown.ts";
import { draftNew, newIdRefusal } from "../domain/transitions.ts";
import type { Input, LibraryEnvironment } from "./ports.ts";
import { readContent, refused, saveEntry, stopped, subject, writableShelf, type WriteResult } from "./write.ts";

/** Drafts a new entry from stdin on the named shelf, and commits it. */
export function addEntry(
  environment: LibraryEnvironment,
  input: Input,
  options: { type: EntryType; id: string; shelf?: string | undefined; created: string; origin?: "agent" | undefined },
): WriteResult {
  const target = writableShelf(environment, options.shelf);
  if (!target.shelf) return stopped(target.error!);
  const shelf = target.shelf;
  const content = readContent(input, "add");
  if (content.text === undefined) return stopped(content.error!);

  const about = subject(shelf.name, options.id);
  const idRefusal = newIdRefusal(shelf.name, options.id, new Set(shelf.snapshot.entries.map((entry) => entry.id)));
  if (idRefusal) return refused(about, [idRefusal]);
  const parseErrors: string[] = [];
  const parsed = parseEntry(shelf.name, options.id, content.text, parseErrors);
  if (parseErrors.length) return refused(about, parseErrors, [], "invalid-entry");
  const draft = draftNew(parsed, options.type, { created: options.created, origin: options.origin });
  if (!draft.ok) return refused(about, [draft.refusal]);
  return saveEntry(environment, shelf, draft.entry, undefined, commitMessage("add", options.id), []);
}
