import type { Entry } from "./entry.ts";

export type ShelfStatus = "ok" | "missing" | "not-git";

export type ShelfSnapshot = {
  name: string;
  status: ShelfStatus;
  entries: Entry[];
  tags: ReadonlySet<string>;
  loadErrors: string[];
};

export type Snapshot = {
  shelves: ShelfSnapshot[];
  hasLegacyData: boolean;
};

export class LibraryIndex {
  private readonly byQualifiedId = new Map<string, Entry>();
  private readonly byId = new Map<string, Entry[]>();

  constructor(entries: Entry[]) {
    for (const entry of entries) {
      this.byQualifiedId.set(`${entry.shelf}/${entry.id}`, entry);
      const matches = this.byId.get(entry.id) ?? [];
      matches.push(entry);
      this.byId.set(entry.id, matches);
    }
  }

  resolve(id: string): Entry[] {
    const separator = id.indexOf("/");
    if (separator >= 0) {
      const entry = this.byQualifiedId.get(id);
      return entry ? [entry] : [];
    }
    return [...(this.byId.get(id) ?? [])];
  }
}
