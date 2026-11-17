import type { LibraryEnvironment } from "./ports.ts";

export type ShelfInfo = {
  name: string;
  default: boolean;
  entries: number;
  status: "ok" | "missing" | "not a Git repository";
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
    };
  });
  return { shelves, exitCode: 0 };
}
