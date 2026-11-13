#!/usr/bin/env node
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { FileStore } from "../src/adapters/file-store.ts";
import {
  parseArgs,
  renderCheck,
  renderFind,
  renderInit,
  renderList,
  renderShow,
  renderUsageError,
} from "../src/adapters/cli.ts";
import { GitCli } from "../src/adapters/git-cli.ts";
import { checkLibrary } from "../src/commands/check.ts";
import { findEntries } from "../src/commands/find.ts";
import { initializeLibrary } from "../src/commands/init.ts";
import { listEntries } from "../src/commands/list.ts";
import { showEntry } from "../src/commands/show.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function main(
  argv = process.argv.slice(2),
  root = ROOT,
  referenceDate = new Date(),
): number {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    return renderUsageError(error);
  }

  const dependencies = { store: new FileStore(root), git: new GitCli(root) };
  if (options.command === "init") {
    return renderInit(initializeLibrary(dependencies), options.json);
  }
  if (options.command === "check") {
    return renderCheck(checkLibrary(dependencies), options.json);
  }
  if (options.command === "find") {
    const result = findEntries(dependencies, options);
    renderFind(result.entries, options.json);
    return result.exitCode;
  }
  if (options.command === "list") {
    return renderList(listEntries(dependencies, options, referenceDate), options.json);
  }
  return renderShow(showEntry(dependencies, { id: options.id!, section: options.section }), options.json);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main();
}
