import { validateLibrary } from "../domain/validation.ts";
import type { CheckResult } from "../domain/validation.ts";
import type { GitRepository, LibraryStore } from "./ports.ts";

export type CheckCommandResult = { result: CheckResult; exitCode: number };

export function checkLibrary(
  dependencies: { store: LibraryStore; git: GitRepository },
): CheckCommandResult {
  const snapshot = dependencies.store.load();
  const result = validateLibrary(snapshot, (entry, target) => dependencies.store.linkTarget(entry, target));
  return { result, exitCode: result.errors.length ? 1 : 0 };
}
