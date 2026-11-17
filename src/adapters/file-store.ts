import { randomBytes } from "node:crypto";
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parse as parseToml } from "smol-toml";
import { TAGS_FILE, checkIdForm, entryFile, type Entry } from "../domain/entry.ts";
import { markdownStructure, readFrontmatter } from "../domain/markdown.ts";
import type { ShelfSnapshot } from "../domain/library.ts";
import type { LinkFact } from "../domain/validation.ts";
import type { LibraryStore } from "../commands/ports.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isInside(folder: string, path: string): boolean {
  const offset = relative(folder, path);
  return offset === "" || (offset !== ".." && !offset.startsWith(`..${sep}`) && !isAbsolute(offset));
}

function realPathOrOriginal(path: string): string {
  const absolute = resolve(path);
  let existing = absolute;
  const suffix: string[] = [];
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) return absolute;
    suffix.unshift(basename(existing));
    existing = parent;
  }
  try {
    return resolve(realpathSync(existing), ...suffix);
  } catch {
    return absolute;
  }
}

export class FileStore implements LibraryStore {
  private readonly root: string;
  private readonly shelfName: string;
  private readonly shelfRoot: string;
  private readonly otherShelves: ReadonlyMap<string, string>;
  private readonly isRepository: () => boolean;
  private paths = new Map<Entry, string>();

  constructor(
    root: string,
    shelfName: string,
    shelfPath: string,
    otherShelves: ReadonlyMap<string, string>,
    isRepository: () => boolean,
  ) {
    this.root = resolve(root);
    this.shelfName = shelfName;
    this.shelfRoot = resolve(shelfPath);
    this.otherShelves = otherShelves;
    this.isRepository = isRepository;
  }

  load(): ShelfSnapshot {
    const entries: Entry[] = [];
    const loadErrors: string[] = [];
    const tags = new Set<string>();
    this.paths = new Map();
    if (!existsSync(this.shelfRoot)) {
      return { name: this.shelfName, status: "missing", entries, tags, loadErrors };
    }

    const status = this.isRepository() ? "ok" : "not-git";
    this.loadTags(tags, loadErrors);
    this.loadEntries(entries, loadErrors);
    return { name: this.shelfName, status, entries, tags, loadErrors };
  }

  linkTarget(entry: Entry, target: string): LinkFact {
    const source = this.paths.get(entry)
      ?? (entry.shelf === this.shelfName ? join(this.shelfRoot, entryFile(entry.id)) : undefined);
    if (!source) return { insideEntries: false, exists: false };
    const file = target.split(/[?#]/, 1)[0];
    const destination = resolve(dirname(source), file);
    const destinationForMatch = realPathOrOriginal(destination);
    const targetShelf = [...this.otherShelves]
      .filter(([, path]) => isInside(realPathOrOriginal(join(path, "entries")), destinationForMatch))
      .sort((left, right) => realPathOrOriginal(join(right[1], "entries")).length - realPathOrOriginal(join(left[1], "entries")).length)[0];
    if (targetShelf && targetShelf[0] !== this.shelfName) {
      return { insideEntries: false, exists: false, targetShelf: targetShelf[0] };
    }
    if (targetShelf) {
      try {
        return { insideEntries: true, exists: existsSync(destination) && statSync(destination).isFile() };
      } catch {
        return { insideEntries: true, exists: false };
      }
    }
    return { insideEntries: false, exists: false };
  }

  createEntriesFolder(): { created: boolean; error?: string } {
    const entriesFolder = join(this.shelfRoot, "entries");
    if (existsSync(entriesFolder)) {
      try {
        return statSync(entriesFolder).isDirectory()
          ? { created: false }
          : { created: false, error: `${this.shelfName}/entries exists and is not a folder` };
      } catch {
        return { created: false, error: `could not inspect ${this.shelfName}/entries` };
      }
    }
    try {
      mkdirSync(entriesFolder, { recursive: true });
      return { created: true };
    } catch {
      return { created: false, error: `could not create ${this.shelfName}/entries/` };
    }
  }

  copyStarterTags(): { created: boolean; error?: string } {
    const tagsPath = join(this.shelfRoot, "tags.toml");
    if (existsSync(tagsPath)) {
      try {
        return statSync(tagsPath).isFile()
          ? { created: false }
          : { created: false, error: `${this.shelfName}/tags.toml exists and is not a file` };
      } catch {
        return { created: false, error: `could not inspect ${this.shelfName}/tags.toml` };
      }
    }
    const starter = join(this.root, "templates/tags.toml");
    if (!existsSync(starter)) {
      return { created: false, error: "templates/tags.toml is missing; cannot create starter tags" };
    }
    try {
      copyFileSync(starter, tagsPath, constants.COPYFILE_EXCL);
      return { created: true };
    } catch {
      return existsSync(tagsPath)
        ? { created: false }
        : { created: false, error: `could not create ${this.shelfName}/tags.toml` };
    }
  }

  readTags(): { text: string; error?: string } {
    const path = join(this.shelfRoot, TAGS_FILE);
    if (!existsSync(path)) return { text: "" };
    try {
      return { text: readFileSync(path, "utf8") };
    } catch {
      return { text: "", error: `${this.shelfName}/${TAGS_FILE}: cannot read tags` };
    }
  }

  writeEntry(id: string, raw: string): { error?: string } {
    return this.writeAtomically(entryFile(id), raw);
  }

  writeTags(text: string): { error?: string } {
    return this.writeAtomically(TAGS_FILE, text);
  }

  /** Writes a temporary file next to the target and renames it, so no half-written file remains. */
  private writeAtomically(relativeFile: string, text: string): { error?: string } {
    const path = join(this.shelfRoot, relativeFile);
    const temporary = join(dirname(path), `.${basename(path)}.${randomBytes(6).toString("hex")}.tmp`);
    try {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(temporary, text, { encoding: "utf8", flag: "wx" });
      renameSync(temporary, path);
      return {};
    } catch {
      rmSync(temporary, { force: true });
      return { error: `could not write ${this.shelfName}/${relativeFile}` };
    }
  }

  private loadTags(tags: Set<string>, loadErrors: string[]): void {
    const path = join(this.shelfRoot, TAGS_FILE);
    const label = `${this.shelfName}/${TAGS_FILE}`;
    if (!existsSync(path)) {
      loadErrors.push(`${label} is missing`);
      return;
    }
    let source: string;
    try {
      source = readFileSync(path, "utf8");
    } catch {
      loadErrors.push(`${label}: cannot read tags`);
      return;
    }
    try {
      const parsed: unknown = parseToml(source);
      if (!isRecord(parsed)) {
        loadErrors.push(`${label}: expected a TOML table`);
        return;
      }
      for (const [tag, description] of Object.entries(parsed)) {
        tags.add(tag);
        if (typeof description !== "string") {
          loadErrors.push(`${label}: description for ${JSON.stringify(tag)} must be a string`);
        }
      }
    } catch {
      loadErrors.push(`${label}: invalid TOML`);
    }
  }

  private loadEntries(entries: Entry[], loadErrors: string[]): void {
    const folder = join(this.shelfRoot, "entries");
    if (!existsSync(folder)) return;
    let files;
    try {
      files = readdirSync(folder, { withFileTypes: true })
        .filter((entry) => entry.isFile())
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      loadErrors.push(`${this.shelfName}/entries/: cannot read entries`);
      return;
    }

    for (const item of files) {
      const path = join(folder, item.name);
      const label = `${this.shelfName}/entries/${item.name}`;
      if (!item.name.endsWith(".md")) {
        loadErrors.push(`${label}: file is not Markdown`);
        continue;
      }
      const id = item.name.slice(0, -3);
      checkIdForm(label, "ID", id, loadErrors);
      try {
        const raw = readFileSync(path, "utf8");
        const parseErrors: string[] = [];
        const parsed = readFrontmatter(raw, label, parseErrors);
        const structure = markdownStructure(parsed.body);
        loadErrors.push(...parseErrors);
        const entry: Entry = { shelf: this.shelfName, id, file: label, raw, ...parsed, ...structure };
        entries.push(entry);
        this.paths.set(entry, path);
      } catch {
        loadErrors.push(`${label}: cannot read entry`);
      }
    }
  }
}
