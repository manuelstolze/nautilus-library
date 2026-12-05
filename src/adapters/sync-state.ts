import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { SyncStatePort } from "../commands/ports.ts";
import { REGISTRY_FILE } from "./shelf-registry.ts";
import { writeFileAtomically } from "./atomic-file.ts";
import { isMissingFile } from "./files.ts";

/** The sync-state file's name, next to the registry in the Library's config folder. */
export const SYNC_STATE_FILE = `${REGISTRY_FILE}.sync-state.json`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * When each shelf last tried to sync, kept on this machine only. The state only saves
 * work: a missing or invalid file counts as no attempts, and a failed write is ignored.
 * Any other read failure is not hidden.
 */
export class SyncStateFile implements SyncStatePort {
  readonly path: string;

  constructor(configFolder: string) {
    this.path = join(resolve(configFolder), SYNC_STATE_FILE);
  }

  lastAttempt(name: string): number | undefined {
    const time = this.readAll()[name];
    return typeof time === "number" && Number.isFinite(time) ? time : undefined;
  }

  record(name: string, time: number): void {
    const attempts = { ...this.readAll(), [name]: time };
    try {
      writeFileAtomically(this.path, `${JSON.stringify({ version: 1, attempts }, null, 2)}\n`);
    } catch {
      // A missed record only makes the next read sync again.
    }
  }

  private readAll(): Record<string, unknown> {
    if (!existsSync(this.path)) return {};
    let text: string;
    try {
      text = readFileSync(this.path, "utf8");
    } catch (error) {
      if (isMissingFile(error)) return {};
      throw error;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return {};
    }
    return isRecord(parsed) && isRecord(parsed.attempts) ? parsed.attempts : {};
  }
}
