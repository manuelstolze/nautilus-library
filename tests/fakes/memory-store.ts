import { parse as parseToml } from "smol-toml";
import { checkIdForm, entryFile, type Entry } from "../../src/domain/entry.ts";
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
  removeStarterTagsError?: string;
  removeEntriesFolderError?: string;
  /** Raw tags.toml text; when unset, it is built from `tags`. */
  tagsText?: string;
  writeError?: string;
  readonly writes: string[] = [];

  readonly name: string;

  constructor(name = "work") {
    this.name = name;
  }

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
    const tags = new Set<string>();
    if (this.tagsFileExists && this.status !== "missing") {
      const tagsError = this.readTags().error;
      if (tagsError) loadErrors.push(tagsError);
      else for (const tag of this.tags) tags.add(tag);
    }
    return { name: this.name, status: this.status, entries, tags, loadErrors };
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

  removeStarterTags(): { error?: string } {
    if (this.removeStarterTagsError) return { error: this.removeStarterTagsError };
    this.tagsFileExists = false;
    this.tagsText = undefined;
    this.tags.clear();
    return {};
  }

  removeEntriesFolder(): { error?: string } {
    if (this.removeEntriesFolderError) return { error: this.removeEntriesFolderError };
    if (this.entryFiles.size > 0) return { error: `could not remove entries of shelf ${this.name}` };
    this.entriesFolderExists = false;
    return {};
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

  readTags(): { text: string; error?: string } {
    if (!this.tagsFileExists) return { text: "" };
    const text = this.tagsText ?? [...this.tags].map((tag) => `${tag} = "${tag} meaning."\n`).join("");
    try {
      parseToml(text);
      return { text };
    } catch {
      return { text, error: `${this.name}/tags.toml: invalid TOML` };
    }
  }

  writeEntry(id: string, raw: string, options: { create?: boolean } = {}): { error?: string } {
    if (this.writeError) return { error: this.writeError };
    if (options.create && this.entryFiles.has(entryFile(id))) {
      return { error: `could not write ${this.name}/${entryFile(id)}: the file already exists` };
    }
    this.entryFiles.set(entryFile(id), raw);
    this.entriesFolderExists = true;
    this.writes.push(entryFile(id));
    return {};
  }

  writeTags(text: string): { error?: string } {
    if (this.writeError) return { error: this.writeError };
    this.tagsText = text;
    this.tagsFileExists = true;
    this.tags.clear();
    if (!this.readTags().error) for (const tag of Object.keys(parseToml(text))) this.tags.add(tag);
    this.writes.push("tags.toml");
    return {};
  }
}
