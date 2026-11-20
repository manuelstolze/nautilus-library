import type { LibraryEnvironment, ShelfAdapters } from "./ports.ts";
import { LibraryError } from "../domain/errors.ts";
import type { ShelfSnapshot } from "../domain/library.ts";
import { isShelfName } from "../domain/shelf.ts";

export type LoadedShelf = {
  name: string;
  path: string;
  adapters: ShelfAdapters;
  snapshot: ShelfSnapshot;
};

export type ShelfSelection = {
  shelves: LoadedShelf[];
  warnings: string[];
  error?: LibraryError;
};

export function loadShelves(
  environment: LibraryEnvironment,
  selectedName?: string,
  skipMissing = false,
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
  const shelves: LoadedShelf[] = [];
  const warnings: string[] = [];
  for (const name of selected) {
    const path = registry.shelves.get(name)!;
    const adapters = environment.openShelf(name, path);
    const snapshot = adapters.store.load();
    if (skipMissing && snapshot.status === "missing") {
      warnings.push(`${name}: shelf is missing; skipped`);
      continue;
    }
    shelves.push({ name, path, adapters, snapshot });
  }
  return { shelves, warnings };
}
