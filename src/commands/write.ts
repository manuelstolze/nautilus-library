import { ID_PATTERN, checkIdForm, entryFile, scalar, type Entry } from "../domain/entry.ts";
import { LibraryError, exitCodeOf } from "../domain/errors.ts";
import { parseEntry } from "../domain/markdown.ts";
import { entryTypesOf, validateEntry, type CheckResult } from "../domain/validation.ts";
import { loadShelves, type LoadedShelf } from "./load-shelves.ts";
import type { Input, LibraryEnvironment } from "./ports.ts";
import { syncAfterWrite } from "./sync-shelves.ts";

/**
 * The result of a write command. `error` is a typed failure, and the exit code
 * is its category's. `written` tells whether the file on the shelf changed: a
 * failed commit (`not-committed`) leaves it written.
 */
export type WriteResult = {
  shelf?: string;
  id?: string;
  status?: string | undefined;
  written: boolean;
  warnings: string[];
  error?: LibraryError;
  exitCode: number;
};

type Subject = { shelf?: string; id?: string };

/** A failure before anything is written. */
export function stopped(error: LibraryError, warnings: string[] = []): WriteResult {
  return { written: false, warnings, error, exitCode: exitCodeOf(error.code) };
}

/**
 * A write that a rule refuses (`refused`), that fails validation (`invalid-entry`),
 * or that a file cannot take (`external`). The errors are in `details.errors`.
 */
export function refused(
  subject: Subject,
  errors: string[],
  warnings: string[] = [],
  code: "refused" | "invalid-entry" | "external" = "refused",
): WriteResult {
  const error = new LibraryError(code, errors.join("; "), { ...subject, errors });
  return { ...subject, written: false, warnings, error, exitCode: exitCodeOf(code) };
}

/** The subject of a result, naming the ID only when it is safe to print. */
export function subject(shelf: string, id: string): Subject {
  return ID_PATTERN.test(id) ? { shelf, id } : { shelf };
}

/** Returns why a shelf cannot take a write, or nothing when it can. */
export function shelfProblem(shelf: LoadedShelf): LibraryError | undefined {
  const details = { shelf: shelf.name };
  if (shelf.snapshot.status === "missing")
    return new LibraryError("shelf-not-found", `${shelf.name}: shelf is missing`, details);
  if (shelf.snapshot.status === "not-git")
    return new LibraryError("external", `${shelf.name}: shelf is not a Git repository`, details);
  return undefined;
}

/** Selects the named shelf for a new entry or tag. There is no default shelf, so a write without one is a usage error. */
export function writableShelf(
  environment: LibraryEnvironment,
  name?: string,
): { shelf?: LoadedShelf; error?: LibraryError } {
  if (!name) {
    return {
      error: new LibraryError("usage", "name the shelf to write to with --shelf <name>; there is no default shelf"),
    };
  }
  const selection = loadShelves(environment, name);
  if (selection.error) return { error: selection.error };
  const shelf = selection.shelves[0];
  const problem = shelfProblem(shelf);
  return problem ? { error: problem } : { shelf };
}

/** Reads the command's content from the input. Empty input is an error. */
export function readContent(input: Input, command: string): { text?: string; error?: LibraryError } {
  const text = input.readStdin();
  if (!text.trim())
    return { error: new LibraryError("usage", `${command} reads its content from stdin, but stdin is empty`) };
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
  checkIdForm(`${entry.shelf}/${entry.id}`, "ID", entry.id, errors);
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

/**
 * Commits one written file on the shelf, then syncs only that shelf. A failed commit keeps
 * the file and is `not-committed`; a failed sync only warns, and the write still succeeds.
 */
export function commitWritten(
  environment: LibraryEnvironment,
  shelf: LoadedShelf,
  file: string,
  message: string,
  result: Subject & { status?: string | undefined },
  warnings: string[],
): WriteResult {
  const committed = shelf.adapters.git.commit(file, message);
  if (committed.error) {
    const message = `commit failed; the change is written but not committed: ${committed.error}`;
    const error = new LibraryError("not-committed", message, {
      shelf: result.shelf,
      ...(result.id === undefined ? {} : { id: result.id }),
      ...(result.status === undefined ? {} : { status: result.status }),
    });
    return { ...result, written: true, warnings, error, exitCode: exitCodeOf(error.code) };
  }
  const synced = syncAfterWrite(environment, { name: shelf.name, remote: shelf.remote, git: shelf.adapters.git });
  return { ...result, written: true, warnings: [...warnings, ...synced], exitCode: 0 };
}

/**
 * Validates an entry, writes it, and commits only its file. Nothing is written when
 * the entry has errors. When the entry did not change, nothing is written, and the
 * file is committed only when it still has uncommitted changes, for example after a
 * failed commit. A new entry (`previousRaw` undefined) never replaces an existing file.
 */
export function saveEntry(
  environment: LibraryEnvironment,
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
  if (validation.errors.length) return refused(target, validation.errors, allWarnings, "invalid-entry");
  const status = scalar(entry.frontmatter, "status");
  if (previousRaw === entry.raw) {
    if (shelf.adapters.git.hasUncommittedChanges(file)) {
      return commitWritten(environment, shelf, file, message, { ...target, status }, allWarnings);
    }
    return {
      ...target,
      status,
      written: false,
      warnings: [...allWarnings, `${shelf.name}/${entry.id} is unchanged; nothing was written or committed`],
      exitCode: 0,
    };
  }
  const written = shelf.adapters.store.writeEntry(entry.id, entry.raw, { create: previousRaw === undefined });
  if (written.error) return refused(target, [written.error], allWarnings, "external");
  return commitWritten(environment, shelf, file, message, { ...target, status }, allWarnings);
}
