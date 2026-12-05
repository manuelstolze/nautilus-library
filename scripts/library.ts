#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  parseArgs,
  readInvocation,
  renderCheck,
  renderDescribe,
  renderError,
  renderFind,
  renderHelp,
  renderList,
  renderShelfList,
  renderShelfResult,
  renderShelfSync,
  renderShow,
  renderVersion,
  renderWarnings,
  renderWrite,
  type ModuleInfo,
} from "../src/adapters/cli.ts";
import { FileStore } from "../src/adapters/file-store.ts";
import { GitCli } from "../src/adapters/git-cli.ts";
import { ShelfRegistryJson } from "../src/adapters/shelf-registry.ts";
import { SyncStateFile } from "../src/adapters/sync-state.ts";
import { StdinInput } from "../src/adapters/stdin.ts";
import { addEntry } from "../src/commands/add.ts";
import { approveEntry } from "../src/commands/approve.ts";
import { archiveEntry } from "../src/commands/archive.ts";
import { checkLibrary } from "../src/commands/check.ts";
import { editEntry } from "../src/commands/edit.ts";
import { findEntries } from "../src/commands/find.ts";
import { listEntries } from "../src/commands/list.ts";
import type { Clock, Input, LibraryEnvironment } from "../src/commands/ports.ts";
import { retypeEntry } from "../src/commands/retype.ts";
import { cloneShelf } from "../src/commands/shelf-clone.ts";
import { createShelf } from "../src/commands/shelf-create.ts";
import { listShelves } from "../src/commands/shelf-list.ts";
import { setShelfRemote } from "../src/commands/shelf-remote.ts";
import { syncShelves } from "../src/commands/shelf-sync.ts";
import { showEntry } from "../src/commands/show.ts";
import { addTag } from "../src/commands/tag-add.ts";
import type { EntryType } from "../src/domain/entry.ts";
import { LibraryError } from "../src/domain/errors.ts";
import { DEFAULT_SYNC_INTERVAL_MS } from "../src/domain/shelf.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The module's name and version from `package.json`, the one place that holds the version. */
export function moduleInfo(): ModuleInfo {
  const { version } = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")) as { version: string };
  return { module: "library", version };
}

/** The Library's config folder: `${XDG_CONFIG_HOME:-~/.config}/nautilus-library`. */
export function configFolder(env: NodeJS.ProcessEnv = process.env): string {
  const xdg = env.XDG_CONFIG_HOME;
  const base = xdg && isAbsolute(xdg) ? xdg : join(env.HOME || homedir(), ".config");
  return join(base, "nautilus-library");
}

/** The environment variable that sets the read sync interval in milliseconds. */
export const SYNC_INTERVAL_VARIABLE = "LIBRARY_READ_SYNC_INTERVAL_MS";

/** The read sync interval from the environment: 15 minutes when unset; an invalid value is a usage error. */
export function syncIntervalFrom(env: NodeJS.ProcessEnv = process.env): number {
  const value = env[SYNC_INTERVAL_VARIABLE];
  if (value === undefined || value === "") return DEFAULT_SYNC_INTERVAL_MS;
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new LibraryError(
      "usage",
      `${SYNC_INTERVAL_VARIABLE} must be a whole number of milliseconds, or 0 to sync on every read`,
    );
  }
  return Number(value);
}

/** The warning after the registry of Library 1.x was copied to the new one. */
export function migrationWarning(location: string): string {
  return (
    `moved the shelf registry from local/shelves.toml to ${location}; the old file is no longer read. ` +
    "Every shelf is there without a remote and there is no default shelf: add a remote with `library shelf remote <name> <url>`, and name the shelf of a new entry with --shelf"
  );
}

/** What the environment sets for one run of the Library. */
export type EnvironmentOptions = {
  /** The folder a relative shelf path resolves against. */
  cwd?: string;
  /** The folder that holds the shelf registry and the sync state. */
  configFolder?: string;
  clock?: Clock;
  /** How long a read waits before it syncs a shelf again; 0 syncs on every read. */
  syncIntervalMs?: number;
};

/** Wires the shelf registry, the sync state, the clock, the stores, and Git for the Library at `root`. */
export function libraryEnvironment(
  root: string,
  options: EnvironmentOptions = {},
): LibraryEnvironment & { registry: ShelfRegistryJson } {
  const folder = options.configFolder ?? configFolder();
  const registry = new ShelfRegistryJson(root, folder, options.cwd ?? process.cwd());
  return {
    registry,
    syncState: new SyncStateFile(folder),
    clock: options.clock ?? { now: () => Date.now() },
    syncIntervalMs: options.syncIntervalMs ?? DEFAULT_SYNC_INTERVAL_MS,
    openShelf(name, path) {
      const shelves = new Map([...registry.read().shelves].map(([shelf, registration]) => [shelf, registration.path]));
      shelves.set(name, path);
      const git = new GitCli(name, path);
      return {
        git,
        store: new FileStore(root, name, path, shelves, () => git.isRepository()),
      };
    },
  };
}

export function main(
  argv = process.argv.slice(2),
  root = ROOT,
  referenceDate = new Date(),
  input: Input = new StdinInput(),
  givenEnvironment?: LibraryEnvironment,
): number {
  const invocation = readInvocation(argv);
  let options;
  let environment: LibraryEnvironment;
  try {
    if (invocation.help) return renderHelp();
    if (invocation.version) return renderVersion(moduleInfo(), invocation.json);
    options = parseArgs(argv);
    if (options.command === "describe") return renderDescribe(moduleInfo(), options.json);
    environment = givenEnvironment ?? libraryEnvironment(root, { syncIntervalMs: syncIntervalFrom() });
  } catch (error) {
    return renderError(error, invocation.json);
  }

  try {
    if (environment.registry.migrateFromLegacy()) renderWarnings([migrationWarning(environment.registry.location)]);
    if (options.command === "shelf list") return renderShelfList(listShelves(environment), options.json);
    if (options.command === "shelf create" || options.command === "shelf clone") {
      const shelfOptions = { name: options.name!, path: options.path!, remote: options.remote! };
      const result =
        options.command === "shelf create"
          ? createShelf(environment, shelfOptions)
          : cloneShelf(environment, shelfOptions);
      return renderShelfResult(options.command, result, options.json);
    }
    if (options.command === "shelf remote") {
      return renderShelfResult(
        options.command,
        setShelfRemote(environment, { name: options.name!, url: options.remote! }),
        options.json,
      );
    }
    if (options.command === "shelf sync")
      return renderShelfSync(syncShelves(environment, { name: options.name }), options.json);
    if (options.command === "check")
      return renderCheck(checkLibrary(environment, { shelf: options.shelf }), options.json);
    if (options.command === "find") return renderFind(findEntries(environment, options), options.json);
    if (options.command === "list") return renderList(listEntries(environment, options, referenceDate), options.json);
    const shelf = options.shelf;
    if (options.command === "add") {
      return renderWrite(
        addEntry(environment, input, {
          type: options.type as EntryType,
          id: options.id!,
          shelf,
          created: referenceDate.toISOString().slice(0, 10),
          origin: options.origin,
        }),
        options.json,
      );
    }
    if (options.command === "edit") {
      return renderWrite(
        editEntry(environment, input, {
          id: options.id!,
          shelf,
          section: options.section,
          smallFix: options.smallFix,
        }),
        options.json,
      );
    }
    if (options.command === "retype") {
      return renderWrite(
        retypeEntry(environment, input, {
          id: options.id!,
          type: options.type as EntryType,
          date: options.date,
          shelf,
        }),
        options.json,
      );
    }
    if (options.command === "approve")
      return renderWrite(approveEntry(environment, { id: options.id!, shelf }, referenceDate), options.json);
    if (options.command === "archive") {
      return renderWrite(
        archiveEntry(environment, { id: options.id!, shelf, replacedBy: options.replacedBy }),
        options.json,
      );
    }
    if (options.command === "tag") {
      return renderWrite(addTag(environment, { name: options.name!, meaning: options.meaning!, shelf }), options.json);
    }
    return renderShow(
      showEntry(environment, {
        id: options.id!,
        section: options.section,
        shelf: options.shelf,
      }),
      options.json,
    );
  } catch (error) {
    return renderError(error, options.json);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main();
}
