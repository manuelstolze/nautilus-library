import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { GitRepository } from "../commands/ports.ts";

export class GitCli implements GitRepository {
  private readonly shelfName: string;
  private readonly shelfPath: string;

  constructor(shelfName: string, shelfPath: string) {
    this.shelfName = shelfName;
    this.shelfPath = resolve(shelfPath);
  }

  isRepository(): boolean {
    const result = spawnSync("git", ["-C", this.shelfPath, "rev-parse", "--show-toplevel"], {
      encoding: "utf8",
    });
    if (result.error || result.status !== 0) return false;
    try {
      return resolve(result.stdout.trim()) === realpathSync(this.shelfPath);
    } catch {
      return false;
    }
  }

  init(): { created: boolean; error?: string } {
    if (this.isRepository()) return { created: false };
    if (existsSync(resolve(this.shelfPath, ".git"))) {
      return { created: false, error: `shelf ${JSON.stringify(this.shelfName)} has invalid Git metadata` };
    }
    try {
      mkdirSync(dirname(this.shelfPath), { recursive: true });
    } catch {
      return { created: false, error: `could not create shelf ${JSON.stringify(this.shelfName)}` };
    }
    const result = spawnSync("git", ["init", "--quiet", this.shelfPath], { encoding: "utf8" });
    if (result.error || result.status !== 0) {
      return { created: false, error: `could not initialize shelf ${JSON.stringify(this.shelfName)} as a Git repository` };
    }
    return { created: true };
  }
}
