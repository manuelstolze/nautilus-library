import { randomBytes } from "node:crypto";
import {
  constants,
  copyFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parse as parseToml } from "smol-toml";
import { TAGS_FILE, checkIdForm, entryFile, type Entry } from "../domain/entry.ts";
import { markdownStructure, readFrontmatter } from "../domain/markdown.ts";
import type { ShelfSnapshot } from "../domain/library.ts";
import type { LinkFact } from "../domain/validation.ts";
import type { LibraryStore } from "../commands/ports.ts";
import { isMissingFile } from "./files.ts";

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
  } catch (error) {
    if (isMissingFile(error)) return absolute;
    throw error;
  }
}

export class FileStore implements LibraryStore {
  private readonly root: string;
  private readonly shelfName: string;
  private readonly shelfRoot: string;
  private readonly otherShelves: ReadonlyMap<string, string>;
  private readonly isRepository: () => boolean;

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
    if (!existsSync(this.shelfRoot)) {
      return { name: this.shelfName, status: "missing", entries, tags, loadErrors };
    }

    const status = this.isRepository() ? "ok" : "not-git";
    this.loadTags(tags, loadErrors);
    this.loadEntries(entries, loadErrors);
    return { name: this.shelfName, status, entries, tags, loadErrors };
  }

  linkTarget(entry: Entry, target: string): LinkFact {
    if (entry.shelf !== this.shelfName) return { insideEntries: false, exists: false };
    const source = join(this.shelfRoot, entryFile(entry.id));
    const file = target.split(/[?#]/, 1)[0];
    const destination = resolve(dirname(source), file);
    const destinationForMatch = realPathOrOriginal(destination);
    const targetShelf = [...this.otherShelves]
      .filter(([, path]) => isInside(realPathOrOriginal(join(path, "entries")), destinationForMatch))
      .sort(
        (left, right) =>
          realPathOrOriginal(join(right[1], "entries")).length - realPathOrOriginal(join(left[1], "entries")).length,
      )[0];
    if (targetShelf && targetShelf[0] !== this.shelfName) {
      return { insideEntries: false, exists: false, targetShelf: targetShelf[0] };
    }
    if (targetShelf) {
      if (!existsSync(destination)) return { insideEntries: true, exists: false };
      try {
        return { insideEntries: true, exists: statSync(destination).isFile() };
      } catch (error) {
        if (isMissingFile(error)) return { insideEntries: true, exists: false };
        throw error;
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
          : { created: false, error: `shelf ${this.shelfName}: entries location is not a folder` };
      } catch {
        // Any failure to inspect the folder is reported as the command's error.
        return { created: false, error: `could not inspect entries of shelf ${this.shelfName}` };
      }
    }
    try {
      mkdirSync(entriesFolder, { recursive: true });
      return { created: true };
    } catch {
      // Any failure to create the folder is reported as the command's error.
      return { created: false, error: `could not create the entries of shelf ${this.shelfName}` };
    }
  }

  removeStarterTags(): { error?: string } {
    try {
      rmSync(join(this.shelfRoot, TAGS_FILE), { force: true });
      return {};
    } catch (error) {
      // Any other removal failure is reported without exposing the shelf path.
      if (isMissingFile(error)) return {};
      return { error: `could not remove tags for shelf ${this.shelfName}` };
    }
  }

  removeEntriesFolder(): { error?: string } {
    try {
      rmdirSync(join(this.shelfRoot, "entries"));
      return {};
    } catch (error) {
      // A non-empty or inaccessible folder stays in place and is reported.
      if (isMissingFile(error)) return {};
      return { error: `could not remove entries of shelf ${this.shelfName}` };
    }
  }

  copyStarterTags(): { created: boolean; error?: string } {
    const tagsPath = join(this.shelfRoot, "tags.toml");
    if (existsSync(tagsPath)) {
      try {
        return statSync(tagsPath).isFile()
          ? { created: false }
          : { created: false, error: `shelf ${this.shelfName}: tags are not a file` };
      } catch {
        // Any failure to inspect the tags is reported as the command's error.
        return { created: false, error: `could not inspect tags of shelf ${this.shelfName}` };
      }
    }
    const starter = join(this.root, "templates/tags.toml");
    if (!existsSync(starter)) {
      return { created: false, error: "starter tags are missing; cannot create tags" };
    }
    try {
      copyFileSync(starter, tagsPath, constants.COPYFILE_EXCL);
      return { created: true };
    } catch {
      // Tags another process created meanwhile are kept; any other failure is reported.
      return existsSync(tagsPath)
        ? { created: false }
        : { created: false, error: `could not create tags for shelf ${this.shelfName}` };
    }
  }

  readTags(): { text: string; error?: string } {
    const path = join(this.shelfRoot, TAGS_FILE);
    if (!existsSync(path)) return { text: "" };
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch {
      // Any failure to read the tags is reported as the command's error.
      return { text: "", error: `shelf ${this.shelfName}: cannot read tags` };
    }
    const errors: string[] = [];
    this.parseTags(text, new Set(), errors);
    return errors.length ? { text, error: errors[0] } : { text };
  }

  writeEntry(id: string, raw: string, options: { create?: boolean } = {}): { error?: string } {
    return this.writeAtomically(entryFile(id), raw, options.create ?? false);
  }

  writeTags(text: string): { error?: string } {
    return this.writeAtomically(TAGS_FILE, text, false);
  }

  /**
   * Writes a temporary file next to the target and renames it, so no half-written file
   * remains. With `create`, it links the temporary file instead, which fails when the
   * target already exists.
   */
  private writeAtomically(relativeFile: string, text: string, create: boolean): { error?: string } {
    const path = join(this.shelfRoot, relativeFile);
    const temporary = join(dirname(path), `.${basename(path)}.${randomBytes(6).toString("hex")}.tmp`);
    try {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(temporary, text, { encoding: "utf8", flag: "wx" });
      if (create) {
        linkSync(temporary, path);
        rmSync(temporary, { force: true });
      } else {
        renameSync(temporary, path);
      }
      return {};
    } catch (error) {
      // Any write failure is reported as the command's error, naming an existing file.
      rmSync(temporary, { force: true });
      const exists = (error as { code?: string }).code === "EEXIST";
      const target =
        relativeFile === TAGS_FILE
          ? `tags for shelf ${this.shelfName}`
          : `entry ${this.shelfName}/${basename(relativeFile, ".md")}`;
      return { error: `could not write ${target}${exists ? ": the file already exists" : ""}` };
    }
  }

  private loadTags(tags: Set<string>, loadErrors: string[]): void {
    const path = join(this.shelfRoot, TAGS_FILE);
    const label = `shelf ${this.shelfName}`;
    if (!existsSync(path)) {
      loadErrors.push(`${label}: tags are missing`);
      return;
    }
    let source: string;
    try {
      source = readFileSync(path, "utf8");
    } catch {
      // Any failure to read the tags is reported as a load error of the shelf.
      loadErrors.push(`${label}: cannot read tags`);
      return;
    }
    this.parseTags(source, tags, loadErrors);
  }

  private parseTags(source: string, tags: Set<string>, errors: string[]): void {
    const label = `shelf ${this.shelfName}: tags`;
    try {
      const parsed: unknown = parseToml(source);
      if (!isRecord(parsed)) {
        errors.push(`${label}: expected a TOML table`);
        return;
      }
      for (const [tag, description] of Object.entries(parsed)) {
        tags.add(tag);
        if (typeof description !== "string") {
          errors.push(`${label}: description for ${JSON.stringify(tag)} must be a string`);
        }
      }
    } catch {
      errors.push(`${label}: invalid TOML`);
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
      // Any failure to list the entries is reported as a load error of the shelf.
      loadErrors.push(`shelf ${this.shelfName}: cannot read entries`);
      return;
    }

    for (const item of files) {
      const path = join(folder, item.name);
      if (!item.name.endsWith(".md")) {
        loadErrors.push(`shelf ${this.shelfName}: found a file that is not Markdown`);
        continue;
      }
      const id = item.name.slice(0, -3);
      const label = `${this.shelfName}/${id}`;
      checkIdForm(label, "ID", id, loadErrors);
      let raw: string;
      try {
        raw = readFileSync(path, "utf8");
      } catch {
        // Any failure to read one entry is reported as a load error of the shelf.
        loadErrors.push(`${label}: cannot read entry`);
        continue;
      }
      const parseErrors: string[] = [];
      const parsed = readFrontmatter(raw, label, parseErrors);
      const structure = markdownStructure(parsed.body);
      loadErrors.push(...parseErrors);
      entries.push({ shelf: this.shelfName, id, file: label, raw, ...parsed, ...structure });
    }
  }
}
