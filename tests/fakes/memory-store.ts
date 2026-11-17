import { checkIdForm, type Entry } from "../../src/domain/entry.ts";
import { markdownStructure, readFrontmatter } from "../../src/domain/markdown.ts";
import type { ShelfSnapshot, ShelfStatus } from "../../src/domain/library.ts";
import type { LinkFact } from "../../src/domain/validation.ts";
import type { LibraryStore } from "../../src/commands/ports.ts";

export class MemoryStore implements LibraryStore {
  readonly entryFiles = new Map<string, string>();
  readonly tags = new Set(["setup"]);
  status: ShelfStatus = "ok";
  entriesFolderExists = true;
  tagsFileExists = true;
  starterTagsAvailable = true;
  createEntriesFolderCalls = 0;
  copyStarterTagsCalls = 0;

  constructor(public readonly name = "work") {}

  load(): ShelfSnapshot {
    const entries: Entry[] = [];
    const loadErrors: string[] = [];
    if (this.status !== "missing") {
      if (!this.tagsFileExists) loadErrors.push(`${this.name}/tags.toml is missing`);
      if (this.entriesFolderExists) {
        const files = [...this.entryFiles.entries()].sort(([left], [right]) => left.localeCompare(right));
        for (const [file, raw] of files) {
          const label = `${this.name}/${file}`;
          if (!file.endsWith(".md")) {
            loadErrors.push(`${label}: file is not Markdown`);
            continue;
          }
          const id = file.split("/").at(-1)!.slice(0, -3);
          checkIdForm(label, "ID", id, loadErrors);
          const parseErrors: string[] = [];
          const parsed = readFrontmatter(raw, label, parseErrors);
          const structure = markdownStructure(parsed.body);
          loadErrors.push(...parseErrors);
          entries.push({ shelf: this.name, id, file: label, raw, ...parsed, ...structure });
        }
      }
    }
    return {
      name: this.name,
      status: this.status,
      entries,
      tags: new Set(this.tagsFileExists ? this.tags : []),
      loadErrors,
    };
  }

  linkTarget(entry: Entry, target: string): LinkFact {
    const file = target.split(/[?#]/, 1)[0];
    const source = entry.file.split("/");
    const parts = source.slice(0, -1);
    for (const part of file.split("/")) {
      if (!part || part === ".") continue;
      if (part === "..") parts.pop();
      else parts.push(part);
    }
    if (parts[0] !== this.name) {
      return { insideEntries: false, exists: false, targetShelf: parts[0] };
    }
    const insideEntries = parts[1] === "entries";
    const relativeFile = parts.slice(1).join("/");
    return { insideEntries, exists: insideEntries && this.entryFiles.has(relativeFile) };
  }

  createEntriesFolder(): { created: boolean } {
    this.createEntriesFolderCalls += 1;
    if (this.entriesFolderExists) return { created: false };
    this.entriesFolderExists = true;
    this.status = "ok";
    return { created: true };
  }

  copyStarterTags(): { created: boolean; error?: string } {
    this.copyStarterTagsCalls += 1;
    if (this.tagsFileExists) return { created: false };
    if (!this.starterTagsAvailable) {
      return { created: false, error: "templates/tags.toml is missing; cannot create starter tags" };
    }
    this.tagsFileExists = true;
    this.tags.clear();
    this.tags.add("setup");
    return { created: true };
  }
}
