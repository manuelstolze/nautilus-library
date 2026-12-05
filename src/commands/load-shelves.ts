import type { LibraryEnvironment, ShelfAdapters } from "./ports.ts";
import { LibraryError } from "../domain/errors.ts";
import type { ShelfSnapshot } from "../domain/library.ts";
import { isShelfName } from "../domain/shelf.ts";
import { syncDueShelves } from "./sync-shelves.ts";

export type LoadedShelf = {
  name: string;
  path: string;
  remote: string | null;
  adapters: ShelfAdapters;
  snapshot: ShelfSnapshot;
};

export type ShelfSelection = {
  shelves: LoadedShelf[];
  warnings: string[];
  error?: LibraryError;
};

/**
 * Loads the named shelf, or every registered shelf. A `read` first syncs the shelves
 * that are due and warns for each shelf without a remote; a write syncs later, after its commit.
 */
export function loadShelves(
  environment: LibraryEnvironment,
  selectedName?: string,
  skipMissing = false,
  read = false,
): ShelfSelection {
  const registry = environment.registry.read();
  const registeredNames = [...registry.shelves.keys()];
  if (selectedName && !registry.shelves.has(selectedName)) {
    const names = registeredNames.length ? registeredNames.join(", ") : "(none)";
    const safe = isShelfName(selectedName);
    const label = safe ? ` ${JSON.stringify(selectedName)}` : "";
    return {
      shelves: [],
      warnings: [],
      error: new LibraryError("shelf-not-found", `unknown shelf${label}; registered shelves: ${names}`, {
        ...(safe ? { shelf: selectedName } : {}),
        registered: registeredNames,
      }),
    };
  }

  const selected = selectedName ? [selectedName] : registeredNames;
  const opened = selected.map((name) => {
    const { path, remote } = registry.shelves.get(name)!;
    return { name, path, remote, adapters: environment.openShelf(name, path) };
  });
  const warnings = read
    ? syncDueShelves(environment, opened.map(({ name, remote, adapters }) => ({ name, remote, git: adapters.git })))
    : [];
  const shelves: LoadedShelf[] = [];
  for (const shelf of opened) {
    const snapshot = shelf.adapters.store.load();
    if (skipMissing && snapshot.status === "missing") {
      warnings.push(`${shelf.name}: shelf is missing; skipped`);
      continue;
    }
    shelves.push({ ...shelf, snapshot });
  }
  return { shelves, warnings };
}
