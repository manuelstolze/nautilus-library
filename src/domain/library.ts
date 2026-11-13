import type { Entry } from "./entry.ts";

export type Snapshot = {
  entries: Entry[];
  tags: ReadonlySet<string>;
  loadErrors: string[];
  hasData: boolean;
  hasGit: boolean;
};

export class LibraryIndex {
  private readonly byId = new Map<string, Entry>();

  constructor(entries: Entry[]) {
    for (const entry of entries) {
      if (!this.byId.has(entry.id)) this.byId.set(entry.id, entry);
    }
  }

  get(id: string): Entry | undefined {
    return this.byId.get(id);
  }
}
