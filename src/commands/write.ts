import { ID_PATTERN, checkIdForm, entryFile, scalar, type Entry } from "../domain/entry.ts";
import { parseEntry } from "../domain/markdown.ts";
import { entryTypesOf, validateEntry, type CheckResult } from "../domain/validation.ts";
import { loadShelves, type LoadedShelf } from "./load-shelves.ts";
import type { Input, LibraryEnvironment } from "./ports.ts";

/**
 * The result of a write command. `error` stops the command before anything is
 * written (exit 2). `errors` are refusals, validation errors, or a failed write or
 * commit (exit 1). `written` tells whether the file on the shelf changed.
 */
export type WriteResult = {
  shelf?: string;
  id?: string;
  status?: string;
  written: boolean;
  errors: string[];
  warnings: string[];
  error?: string;
  exitCode: number;
};

type Subject = { shelf?: string; id?: string };

export function stopped(error: string, warnings: string[] = []): WriteResult {
  return { written: false, errors: [], warnings, error, exitCode: 2 };
}

export function refused(subject: Subject, errors: string[], warnings: string[] = []): WriteResult {
  return { ...subject, written: false, errors, warnings, exitCode: 1 };
}

/** The subject of a result, naming the ID only when it is safe to print. */
export function subject(shelf: string, id: string): Subject {
  return ID_PATTERN.test(id) ? { shelf, id } : { shelf };
}

/** Returns why a shelf cannot take a write, or nothing when it can. */
export function shelfProblem(shelf: LoadedShelf): string | undefined {
  if (shelf.snapshot.status === "missing") return `${shelf.name}: shelf is missing`;
  if (shelf.snapshot.status === "not-git") return `${shelf.name}: shelf is not a Git repository`;
  return undefined;
}

/** Selects the named shelf, or the default shelf, for a new entry or tag. */
export function writableShelf(environment: LibraryEnvironment, name?: string): { shelf?: LoadedShelf; error?: string } {
  const selected = name ?? environment.registry.read().default;
  if (!selected) return { error: "no default shelf; create one with `init <name>` or use --shelf <name>" };
  const selection = loadShelves(environment, selected);
  if (selection.error) return { error: selection.error };
  const shelf = selection.shelves[0];
  const problem = shelfProblem(shelf);
  return problem ? { error: problem } : { shelf };
}

/** Reads the command's content from the input. Empty input is an error. */
export function readContent(input: Input, command: string): { text?: string; error?: string } {
  const text = input.readStdin();
  if (!text.trim()) return { error: `${command} reads its content from stdin, but stdin is empty` };
  return { text: text.endsWith("\n") ? text : `${text}\n` };
}

/**
 * Checks an entry with the `check` rules of its shelf, as if it were already on it: the
 * shelf's tags, the text as it will be written, the ID form, and the entry rules.
 */
export function validateOnShelf(shelf: LoadedShelf, entry: Entry): CheckResult {
  const errors: string[] = [];
  const tags = shelf.adapters.store.readTags();
  if (tags.error) errors.push(tags.error);
  checkIdForm(entry.file, "ID", entry.id, errors);
  const written = parseEntry(shelf.name, entry.id, entry.raw, errors);
  const entryTypes = entryTypesOf(shelf.snapshot.entries);
  entryTypes.set(entry.id, scalar(written.frontmatter, "type"));
  const result = validateEntry(written, {
    shelf: shelf.name,
    tags: shelf.snapshot.tags,
    entryTypes,
    linkFacts: (item, target) => shelf.adapters.store.linkTarget(item, target),
  });
  return { errors: [...errors, ...result.errors], warnings: result.warnings };
}

/** Commits one written file on the shelf. A failed commit keeps the file and exits 1. */
export function commitWritten(
  shelf: LoadedShelf,
  file: string,
  message: string,
  result: Subject & { status?: string },
  warnings: string[],
): WriteResult {
  const committed = shelf.adapters.git.commit(file, message);
  if (committed.error) {
    return {
      ...result,
      written: true,
      errors: [`commit failed; the change is written but not committed: ${committed.error}`],
      warnings,
      exitCode: 1,
    };
  }
  return { ...result, written: true, errors: [], warnings, exitCode: 0 };
}

/**
 * Validates an entry, writes it, and commits only its file. Nothing is written when
 * the entry has errors. When the entry did not change, nothing is written, and the
 * file is committed only when it still has uncommitted changes, for example after a
 * failed commit. A new entry (`previousRaw` undefined) never replaces an existing file.
 */
export function saveEntry(
  shelf: LoadedShelf,
  entry: Entry,
  previousRaw: string | undefined,
  message: string,
  warnings: string[],
): WriteResult {
  const file = entryFile(entry.id);
  const target = { shelf: shelf.name, id: entry.id };
  const validation = validateOnShelf(shelf, entry);
  const allWarnings = [...warnings, ...validation.warnings];
  if (validation.errors.length) return refused(target, validation.errors, allWarnings);
  const status = scalar(entry.frontmatter, "status");
  if (previousRaw === entry.raw) {
    if (shelf.adapters.git.hasUncommittedChanges(file)) {
      return commitWritten(shelf, file, message, { ...target, status }, allWarnings);
    }
    return {
      ...target,
      status,
      written: false,
      errors: [],
      warnings: [...allWarnings, `${shelf.name}/${entry.id} is unchanged; nothing was written or committed`],
      exitCode: 0,
    };
  }
  const written = shelf.adapters.store.writeEntry(entry.id, entry.raw, { create: previousRaw === undefined });
  if (written.error) return refused(target, [written.error], allWarnings);
  return commitWritten(shelf, file, message, { ...target, status }, allWarnings);
}
