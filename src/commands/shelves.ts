import type { LibraryEnvironment } from "./ports.ts";

export type ShelfInfo = {
  name: string;
  default: boolean;
  entries: number;
  status: "ok" | "missing" | "not a Git repository";
  /** Whether the shelf's registered path is the Library root or lies inside it; the shelf stays usable. */
  inside_library_root: boolean;
};

export type ShelvesResult = { shelves: ShelfInfo[]; exitCode: number };

export function listShelves(environment: LibraryEnvironment): ShelvesResult {
  const registry = environment.registry.read();
  const shelves = [...registry.shelves].map(([name, path]): ShelfInfo => {
    const snapshot = environment.openShelf(name, path).store.load();
    return {
      name,
      default: registry.default === name,
      entries: snapshot.entries.length,
      status: snapshot.status === "not-git" ? "not a Git repository" : snapshot.status,
      inside_library_root: environment.registry.insideRoot(path),
    };
  });
  return { shelves, exitCode: 0 };
}
