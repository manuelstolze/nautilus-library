/** A registered shelf: its absolute path and the URL of its remote, or `null` for a shelf migrated without one. */
export type ShelfRegistration = {
  path: string;
  remote: string | null;
};

/** The shelf registry: each registered shelf by name. There is no default shelf (ADR 0006). */
export type ShelfRegistry = {
  shelves: Map<string, ShelfRegistration>;
};

/** The registry of Library 1.x, read from `local/shelves.toml`: shelf paths by name and an optional default. */
export type LegacyShelfRegistry = {
  default?: string;
  shelves: Map<string, string>;
};

/** Whether a resolved shelf path is the Library root or lies inside it, after resolving `..` and symbolic links. */
export type ShelfPathLocation = {
  insideLibrary: boolean;
};

export const INSIDE_LIBRARY_ROOT = "a shelf must not lie inside the Library root";

/** The sync interval for reads when none is set: 15 minutes. */
export const DEFAULT_SYNC_INTERVAL_MS = 15 * 60 * 1000;

const SHELF_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isShelfName(name: string): boolean {
  return SHELF_NAME_PATTERN.test(name);
}

/** Returns why a remote URL is not usable, or nothing when it is. */
export function remoteProblem(url: string): string | undefined {
  if (!url.trim()) return "the remote URL is empty";
  if (url.startsWith("-")) return "the remote URL must not start with -";
  if (/\s/.test(url)) return "the remote URL must not contain whitespace";
  return undefined;
}

export function validateShelfRegistration(
  name: string,
  path: string,
  registry: ShelfRegistry,
  location: ShelfPathLocation,
): string | undefined {
  if (!isShelfName(name)) {
    return "invalid shelf name: use lowercase kebab-case";
  }
  const registered = registry.shelves.get(name);
  if (registered !== undefined && registered.path !== path) {
    return `shelf name ${JSON.stringify(name)} is already registered for another path`;
  }
  for (const [registeredName, registration] of registry.shelves) {
    if (registeredName !== name && registration.path === path) {
      return `path is already registered as shelf ${JSON.stringify(registeredName)}`;
    }
  }
  if (location.insideLibrary) return INSIDE_LIBRARY_ROOT;
  return undefined;
}

/** Registers a shelf, or replaces its registration. */
export function registerShelf(
  registry: ShelfRegistry,
  name: string,
  path: string,
  remote: string | null,
): ShelfRegistry {
  const shelves = new Map(registry.shelves);
  shelves.set(name, { path, remote });
  return { shelves };
}

/** Records or replaces the remote of a registered shelf. */
export function setShelfRemote(registry: ShelfRegistry, name: string, remote: string): ShelfRegistry {
  const current = registry.shelves.get(name);
  if (!current) return registry;
  return registerShelf(registry, name, current.path, remote);
}

/** Maps a Library 1.x registry to the new one: every shelf without a remote, and the default dropped. */
export function migrateLegacyRegistry(legacy: LegacyShelfRegistry): ShelfRegistry {
  const shelves = new Map<string, ShelfRegistration>();
  for (const [name, path] of legacy.shelves) shelves.set(name, { path, remote: null });
  return { shelves };
}

/**
 * Whether a shelf is due for a sync on a read: it never had a sync attempt, the
 * interval is 0, or its last attempt is at least the interval ago. Times are in milliseconds.
 */
export function isSyncDue(lastAttempt: number | undefined, now: number, intervalMs: number): boolean {
  if (lastAttempt === undefined || intervalMs === 0) return true;
  return now - lastAttempt >= intervalMs;
}

/** The warning for a shelf that has no remote: it still works, but nothing backs it up. */
export function noRemoteWarning(name: string): string {
  return `${name}: shelf has no remote and is not synced; add one with \`library shelf remote ${name} <url>\``;
}
