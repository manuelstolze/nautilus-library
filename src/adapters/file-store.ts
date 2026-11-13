import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parse as parseToml } from "smol-toml";
import { checkIdForm, type Entry } from "../domain/entry.ts";
import { readFrontmatter, markdownStructure } from "../domain/markdown.ts";
import type { Snapshot } from "../domain/library.ts";
import type { LinkFact } from "../domain/validation.ts";
import type { LibraryStore } from "../commands/ports.ts";

const DATA_DIR = "data";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export class FileStore implements LibraryStore {
  private readonly root: string;
  private readonly dataRoot: string;
  private paths = new Map<Entry, string>();

  constructor(root: string) {
    this.root = resolve(root);
    this.dataRoot = join(this.root, DATA_DIR);
  }

  load(): Snapshot {
    const hasData = existsSync(this.dataRoot);
    const hasGit = existsSync(join(this.dataRoot, ".git"));
    const entries: Entry[] = [];
    const loadErrors: string[] = [];
    const tags = new Set<string>();
    this.paths = new Map();
    if (!hasData) return { entries, tags, loadErrors, hasData, hasGit };

    this.loadTags(tags, loadErrors);
    this.loadEntries(entries, loadErrors);
    return { entries, tags, loadErrors, hasData, hasGit };
  }

  linkTarget(entry: Entry, target: string): LinkFact {
    const source = this.paths.get(entry);
    if (!source) return { insideEntries: false, exists: false };
    const file = target.split(/[?#]/, 1)[0];
    const destination = resolve(dirname(source), file);
    const entriesFolder = join(this.dataRoot, "entries");
    const fromEntries = relative(entriesFolder, destination);
    if (fromEntries === ".." || fromEntries.startsWith(`..${sep}`) || isAbsolute(fromEntries)) {
      return { insideEntries: false, exists: false };
    }
    try {
      return { insideEntries: true, exists: existsSync(destination) && statSync(destination).isFile() };
    } catch {
      return { insideEntries: true, exists: false };
    }
  }

  createEntriesFolder(): { created: boolean } {
    const entriesFolder = join(this.dataRoot, "entries");
    if (existsSync(entriesFolder)) return { created: false };
    mkdirSync(entriesFolder);
    return { created: true };
  }

  copyStarterTags(): { created: boolean; error?: string } {
    const tagsPath = join(this.dataRoot, "tags.toml");
    if (existsSync(tagsPath)) return { created: false };
    const starter = join(this.root, "templates/tags.toml");
    if (!existsSync(starter)) {
      return { created: false, error: "templates/tags.toml is missing; cannot create starter tags" };
    }
    copyFileSync(starter, tagsPath);
    return { created: true };
  }

  private loadTags(tags: Set<string>, loadErrors: string[]): void {
    const path = join(this.dataRoot, "tags.toml");
    if (!existsSync(path)) {
      loadErrors.push(`${DATA_DIR}/tags.toml is missing`);
      return;
    }
    try {
      const parsed: unknown = parseToml(readFileSync(path, "utf8"));
      if (!isRecord(parsed)) {
        loadErrors.push(`${DATA_DIR}/tags.toml: expected a TOML table`);
        return;
      }
      for (const [tag, description] of Object.entries(parsed)) {
        tags.add(tag);
        if (typeof description !== "string") {
          loadErrors.push(`${DATA_DIR}/tags.toml: description for ${JSON.stringify(tag)} must be a string`);
        }
      }
    } catch (error) {
      loadErrors.push(`${DATA_DIR}/tags.toml: invalid TOML: ${errorMessage(error)}`);
    }
  }

  private loadEntries(entries: Entry[], loadErrors: string[]): void {
    const folder = join(this.dataRoot, "entries");
    if (!existsSync(folder)) return;
    let files;
    try {
      files = readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isFile()).sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
      loadErrors.push(`${DATA_DIR}/entries/: cannot read entries: ${errorMessage(error)}`);
      return;
    }

    for (const file of files) {
      const path = join(folder, file.name);
      const label = relative(this.root, path);
      if (!file.name.endsWith(".md")) {
        loadErrors.push(`${label}: file is not Markdown`);
        continue;
      }
      const id = file.name.slice(0, -3);
      checkIdForm(label, "ID", id, loadErrors);
      try {
        const raw = readFileSync(path, "utf8");
        const parseErrors: string[] = [];
        const parsed = readFrontmatter(raw, label, parseErrors);
        const structure = markdownStructure(parsed.body);
        loadErrors.push(...parseErrors);
        const entry: Entry = { id, file: label, raw, ...parsed, ...structure };
        entries.push(entry);
        this.paths.set(entry, path);
      } catch (error) {
        loadErrors.push(`${label}: cannot read entry: ${errorMessage(error)}`);
      }
    }
  }
}
