import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parse as parseToml, stringify as stringifyToml } from "smol-toml";
import { LibraryError } from "../domain/errors.ts";
import { isShelfName, registerShelf, type ShelfRegistry } from "../domain/shelf.ts";
import type { ResolvedShelfPath, ShelfRegistryPort } from "../commands/ports.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isInside(folder: string, path: string): boolean {
  const offset = relative(folder, path);
  return offset === "" || (offset !== ".." && !offset.startsWith(`..${sep}`) && !isAbsolute(offset));
}

function isStrictlyInside(folder: string, path: string): boolean {
  return isInside(folder, path) && resolve(folder) !== resolve(path);
}

function canonicalPath(path: string): string {
  const absolute = resolve(path);
  let existing = absolute;
  const suffix: string[] = [];
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) return absolute;
    suffix.unshift(basename(existing));
    existing = parent;
  }
  return resolve(realpathSync(existing), ...suffix);
}

export class ShelfRegistryFile implements ShelfRegistryPort {
  private readonly root: string;
  private readonly cwd: string;
  private readonly registryPath: string;

  /** A relative shelf path resolves against `cwd`, the folder the command runs in, never against the Library root. */
  constructor(root: string, cwd = process.cwd()) {
    this.root = canonicalPath(root);
    this.cwd = resolve(cwd);
    this.registryPath = join(this.root, "local", "shelves.toml");
  }

  read(): ShelfRegistry {
    if (!existsSync(this.registryPath)) return { shelves: new Map() };
    let parsed: unknown;
    try {
      parsed = parseToml(readFileSync(this.registryPath, "utf8"));
    } catch {
      throw new LibraryError("external", "the shelf registry is invalid TOML");
    }
    if (!isRecord(parsed) || (parsed.default !== undefined && typeof parsed.default !== "string") || !isRecord(parsed.shelves)) {
      throw new LibraryError("external", "the shelf registry must contain an optional default and a shelves table");
    }
    const shelves = new Map<string, string>();
    for (const [name, path] of Object.entries(parsed.shelves)) {
      if (!isShelfName(name)) throw new LibraryError("external", "the shelf registry has an invalid shelf name");
      if (typeof path !== "string" || !isAbsolute(path)) {
        throw new LibraryError("external", `the shelf registry has an invalid path for shelf ${JSON.stringify(name)}`);
      }
      shelves.set(name, canonicalPath(path));
    }
    if (typeof parsed.default === "string" && !shelves.has(parsed.default)) {
      throw new LibraryError("external", "the shelf registry default must name a registered shelf");
    }
    return {
      ...(typeof parsed.default === "string" ? { default: parsed.default } : {}),
      shelves,
    };
  }

  register(name: string, path: string, makeDefault: boolean): { error?: string } {
    let registry: ShelfRegistry;
    try {
      registry = registerShelf(this.read(), name, resolve(path), makeDefault);
      mkdirSync(dirname(this.registryPath), { recursive: true });
      const shelves = Object.fromEntries(registry.shelves);
      const document = stringifyToml({ default: registry.default, shelves });
      if (!existsSync(this.registryPath) || readFileSync(this.registryPath, "utf8") !== document) {
        writeFileSync(this.registryPath, document, "utf8");
      }
      return {};
    } catch {
      return { error: "could not update the shelf registry" };
    }
  }

  resolvePath(path: string): ResolvedShelfPath {
    const absolutePath = canonicalPath(resolve(this.cwd, path));
    const localPath = canonicalPath(join(this.root, "local"));
    return {
      path: absolutePath,
      insideLibrary: isInside(this.root, absolutePath),
      insideLocal: isStrictlyInside(localPath, absolutePath),
    };
  }

  hasLegacyData(): boolean {
    return existsSync(join(this.root, "data"));
  }
}
