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
  renderInit,
  renderList,
  renderShelves,
  renderShow,
  renderVersion,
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
import { initializeShelf } from "../src/commands/init.ts";
import { listEntries } from "../src/commands/list.ts";
import type { Clock, Input, LibraryEnvironment } from "../src/commands/ports.ts";
import { retypeEntry } from "../src/commands/retype.ts";
import { listShelves } from "../src/commands/shelves.ts";
import { showEntry } from "../src/commands/show.ts";
import { addTag } from "../src/commands/tag-add.ts";
import type { EntryType } from "../src/domain/entry.ts";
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
export function libraryEnvironment(root: string, options: EnvironmentOptions = {}): LibraryEnvironment & { registry: ShelfRegistryJson } {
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
  environment = libraryEnvironment(root),
): number {
  const invocation = readInvocation(argv);
  let options;
  try {
    if (invocation.help) return renderHelp();
    if (invocation.version) return renderVersion(moduleInfo(), invocation.json);
    options = parseArgs(argv);
    if (options.command === "describe") return renderDescribe(moduleInfo(), options.json);
  } catch (error) {
    return renderError(error, invocation.json);
  }

  try {
    if (options.command === "init") {
      return renderInit(initializeShelf(environment, {
        name: options.name!,
        path: options.path!,
        makeDefault: options.makeDefault,
      }), options.json);
    }
    if (options.command === "shelves") return renderShelves(listShelves(environment), options.json);
    if (options.command === "check") return renderCheck(checkLibrary(environment, { shelf: options.shelf }), options.json);
    if (options.command === "find") return renderFind(findEntries(environment, options), options.json);
    if (options.command === "list") return renderList(listEntries(environment, options, referenceDate), options.json);
    const shelf = options.shelf;
    if (options.command === "add") {
      return renderWrite(addEntry(environment, input, {
        type: options.type as EntryType,
        id: options.id!,
        shelf,
        created: referenceDate.toISOString().slice(0, 10),
        origin: options.origin,
      }), options.json);
    }
    if (options.command === "edit") {
      return renderWrite(editEntry(environment, input, {
        id: options.id!,
        shelf,
        section: options.section,
        smallFix: options.smallFix,
      }), options.json);
    }
    if (options.command === "retype") {
      return renderWrite(retypeEntry(environment, input, {
        id: options.id!,
        type: options.type as EntryType,
        date: options.date,
        shelf,
      }), options.json);
    }
    if (options.command === "approve") return renderWrite(approveEntry(environment, { id: options.id!, shelf }, referenceDate), options.json);
    if (options.command === "archive") {
      return renderWrite(archiveEntry(environment, { id: options.id!, shelf, replacedBy: options.replacedBy }), options.json);
    }
    if (options.command === "tag") {
      return renderWrite(addTag(environment, { name: options.name!, meaning: options.meaning!, shelf }), options.json);
    }
    return renderShow(showEntry(environment, {
      id: options.id!,
      section: options.section,
      shelf: options.shelf,
    }), options.json);
  } catch (error) {
    return renderError(error, options.json);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main();
}
