import { exitCodeOf, type LibraryError } from "../domain/errors.ts";
import { validateLibrary } from "../domain/validation.ts";
import type { CheckResult } from "../domain/validation.ts";
import type { Snapshot } from "../domain/library.ts";
import { loadShelves } from "./load-shelves.ts";
import type { LibraryEnvironment } from "./ports.ts";

/** The check's report, or an error when it cannot run. A report with errors exits with the `refused` code, 3. */
export type CheckCommandResult = { result: CheckResult; exitCode: number; error?: LibraryError };

export function checkLibrary(
  environment: LibraryEnvironment,
  options: { shelf?: string } = {},
): CheckCommandResult {
  const selection = loadShelves(environment, options.shelf);
  if (selection.error) {
    return { result: { errors: [], warnings: [] }, exitCode: exitCodeOf(selection.error.code), error: selection.error };
  }
  const snapshot: Snapshot = {
    shelves: selection.shelves.map(({ snapshot: shelf }) => shelf),
    hasLegacyData: environment.hasLegacyData(),
  };
  const stores = new Map(selection.shelves.map(({ name, adapters }) => [name, adapters.store]));
  const result = validateLibrary(snapshot, (entry, target) =>
    stores.get(entry.shelf)?.linkTarget(entry, target) ?? { insideEntries: false, exists: false },
  );
  return { result, exitCode: result.errors.length ? exitCodeOf("refused") : 0 };
}
