import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parse as parseToml } from "smol-toml";
import { LibraryError } from "../domain/errors.ts";
import {
  isShelfName,
  migrateLegacyRegistry,
  registerShelf,
  setShelfRemote,
  type LegacyShelfRegistry,
  type ShelfRegistration,
  type ShelfRegistry,
} from "../domain/shelf.ts";
import type { ResolvedShelfPath, ShelfRegistryPort } from "../commands/ports.ts";
import { writeFileAtomically } from "./atomic-file.ts";
import { isMissingFile } from "./files.ts";

/** The registry's file name in the Library's config folder. */
export const REGISTRY_FILE = "shelves.json";
const FORMAT_VERSION = 1;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isInside(folder: string, path: string): boolean {
  const offset = relative(folder, path);
  return offset === "" || (offset !== ".." && !offset.startsWith(`..${sep}`) && !isAbsolute(offset));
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

/**
 * The shelf registry in `shelves.json` in the Library's config folder, one per machine
 * (ADR 0006). It migrates the Library 1.x registry, `local/shelves.toml` in the Library
 * root, once, and never reads it again.
 */
export class ShelfRegistryJson implements ShelfRegistryPort {
  private readonly root: string;
  private readonly cwd: string;
  readonly registryPath: string;
  readonly location: string;
  private readonly legacyPath: string;

  /**
   * `configFolder` holds `shelves.json`. A relative shelf path resolves against `cwd`,
   * the folder the command runs in, never against the Library root.
   */
  constructor(root: string, configFolder: string, cwd = process.cwd()) {
    this.root = canonicalPath(root);
    this.cwd = resolve(cwd);
    this.registryPath = join(resolve(configFolder), REGISTRY_FILE);
    this.location = this.registryPath;
    this.legacyPath = join(this.root, "local", "shelves.toml");
  }

  read(): ShelfRegistry {
    if (!existsSync(this.registryPath)) return { shelves: new Map() };
    let text: string;
    try {
      text = readFileSync(this.registryPath, "utf8");
    } catch (error) {
      if (isMissingFile(error)) return { shelves: new Map() };
      throw error;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new LibraryError("external", "the shelf registry is not valid JSON");
    }
    if (!isRecord(parsed) || parsed.version !== FORMAT_VERSION || !isRecord(parsed.shelves)) {
      throw new LibraryError("external", `the shelf registry must hold version ${FORMAT_VERSION} and a shelves object`);
    }
    const shelves = new Map<string, ShelfRegistration>();
    for (const [name, value] of Object.entries(parsed.shelves)) {
      if (!isShelfName(name)) throw new LibraryError("external", "the shelf registry has an invalid shelf name");
      const label = JSON.stringify(name);
      if (!isRecord(value) || typeof value.path !== "string" || !isAbsolute(value.path)) {
        throw new LibraryError("external", `the shelf registry has an invalid path for shelf ${label}`);
      }
      if (value.remote !== null && (typeof value.remote !== "string" || !value.remote)) {
        throw new LibraryError("external", `the shelf registry has an invalid remote for shelf ${label}`);
      }
      shelves.set(name, { path: canonicalPath(value.path), remote: value.remote });
    }
    return { shelves };
  }

  register(name: string, path: string, remote: string | null): { error?: string } {
    return this.update((registry) => registerShelf(registry, name, resolve(path), remote));
  }

  setRemote(name: string, url: string): { error?: string } {
    return this.update((registry) => setShelfRemote(registry, name, url));
  }

  migrateFromLegacy(): boolean {
    if (existsSync(this.registryPath) || !existsSync(this.legacyPath)) return false;
    const registry = migrateLegacyRegistry(this.readLegacy());
    try {
      this.write(registry);
    } catch {
      // Any write failure stops the migration with the Library's own external error.
      throw new LibraryError("external", "could not write the shelf registry while migrating the old one");
    }
    return true;
  }

  resolvePath(path: string): ResolvedShelfPath {
    const absolutePath = canonicalPath(resolve(this.cwd, path));
    return { path: absolutePath, insideLibrary: this.insideRoot(absolutePath) };
  }

  insideRoot(path: string): boolean {
    return isInside(this.root, canonicalPath(path));
  }

  private update(change: (registry: ShelfRegistry) => ShelfRegistry): { error?: string } {
    try {
      this.write(change(this.read()));
      return {};
    } catch {
      // A registry that cannot be read or written is reported as a failed update.
      return { error: "could not update the shelf registry" };
    }
  }

  private write(registry: ShelfRegistry): void {
    const shelves = Object.fromEntries(
      [...registry.shelves].map(([name, { path, remote }]) => [name, { path, remote }]),
    );
    const document = `${JSON.stringify({ version: FORMAT_VERSION, shelves }, null, 2)}\n`;
    if (existsSync(this.registryPath) && readFileSync(this.registryPath, "utf8") === document) return;
    writeFileAtomically(this.registryPath, document);
  }

  /** Reads `local/shelves.toml`, the registry of Library 1.x. */
  private readLegacy(): LegacyShelfRegistry {
    const text = readFileSync(this.legacyPath, "utf8");
    let parsed: unknown;
    try {
      parsed = parseToml(text);
    } catch {
      throw new LibraryError("external", "the old shelf registry is invalid TOML");
    }
    if (
      !isRecord(parsed) ||
      (parsed.default !== undefined && typeof parsed.default !== "string") ||
      !isRecord(parsed.shelves)
    ) {
      throw new LibraryError("external", "the old shelf registry must contain an optional default and a shelves table");
    }
    const shelves = new Map<string, string>();
    for (const [name, path] of Object.entries(parsed.shelves)) {
      if (!isShelfName(name)) throw new LibraryError("external", "the old shelf registry has an invalid shelf name");
      if (typeof path !== "string" || !isAbsolute(path)) {
        throw new LibraryError(
          "external",
          `the old shelf registry has an invalid path for shelf ${JSON.stringify(name)}`,
        );
      }
      shelves.set(name, canonicalPath(path));
    }
    return { ...(typeof parsed.default === "string" ? { default: parsed.default } : {}), shelves };
  }
}
