import { checkIdForm, type Entry } from "../../src/domain/entry.ts";
import { markdownStructure, readFrontmatter } from "../../src/domain/markdown.ts";
import type { Snapshot } from "../../src/domain/library.ts";
import type { LinkFact } from "../../src/domain/validation.ts";
import type { LibraryStore } from "../../src/commands/ports.ts";

export class MemoryStore implements LibraryStore {
  readonly entryFiles = new Map<string, string>();
  readonly tags = new Set(["setup"]);
  hasData = true;
  hasGit = true;
  entriesFolderExists = true;
  tagsFileExists = true;
  starterTagsAvailable = true;
  createEntriesFolderCalls = 0;
  copyStarterTagsCalls = 0;

  load(): Snapshot {
    const entries: Entry[] = [];
    const loadErrors: string[] = [];
    if (this.hasData) {
      if (!this.tagsFileExists) loadErrors.push("data/tags.toml is missing");
      if (this.entriesFolderExists) {
        const files = [...this.entryFiles.entries()].sort(([left], [right]) => left.localeCompare(right));
        for (const [file, raw] of files) {
          if (!file.endsWith(".md")) {
            loadErrors.push(`${file}: file is not Markdown`);
            continue;
          }
          const id = file.split("/").at(-1)!.slice(0, -3);
          checkIdForm(file, "ID", id, loadErrors);
          const parseErrors: string[] = [];
          const parsed = readFrontmatter(raw, file, parseErrors);
          const structure = markdownStructure(parsed.body);
          loadErrors.push(...parseErrors);
          entries.push({ id, file, raw, ...parsed, ...structure });
        }
      }
    }
    return {
      entries,
      tags: new Set(this.tagsFileExists ? this.tags : []),
      loadErrors,
      hasData: this.hasData,
      hasGit: this.hasGit,
    };
  }

  linkTarget(entry: Entry, target: string): LinkFact {
    const file = target.split(/[?#]/, 1)[0];
    const parts = entry.file.split("/").slice(0, -1);
    for (const part of file.split("/")) {
      if (!part || part === ".") continue;
      if (part === "..") {
        if (parts.length <= 2) return { insideEntries: false, exists: false };
        parts.pop();
      } else {
        parts.push(part);
      }
    }
    const insideEntries = parts[0] === "data" && parts[1] === "entries";
    const resolved = parts.join("/");
    return { insideEntries, exists: insideEntries && this.entryFiles.has(resolved) };
  }

  createEntriesFolder(): { created: boolean } {
    this.createEntriesFolderCalls += 1;
    if (this.entriesFolderExists) return { created: false };
    this.hasData = true;
    this.entriesFolderExists = true;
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
