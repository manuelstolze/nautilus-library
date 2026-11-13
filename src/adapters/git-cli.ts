import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import type { GitRepository } from "../commands/ports.ts";

const DATA_DIR = "data";

export class GitCli implements GitRepository {
  private readonly dataRoot: string;

  constructor(root: string) {
    this.dataRoot = join(resolve(root), DATA_DIR);
  }

  isRepository(): boolean {
    return existsSync(join(this.dataRoot, ".git"));
  }

  init(): { created: boolean; error?: string } {
    if (this.isRepository()) return { created: false };
    const result = spawnSync("git", ["init", "--quiet", this.dataRoot], { encoding: "utf8" });
    if (result.error) return { created: false, error: `could not run git init: ${result.error.message}` };
    if (result.status !== 0) return { created: false, error: `git init ${DATA_DIR} failed: ${result.stderr.trim()}` };
    return { created: true };
  }
}
