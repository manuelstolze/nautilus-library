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

  commit(relativeFile: string, message: string): { error?: string } {
    const add = this.git(["add", "--", relativeFile]);
    if (add.error) return { error: `could not stage ${this.shelfName}/${relativeFile}: ${add.error}` };
    const commit = this.git(["commit", "--quiet", "--only", "-m", message, "--", relativeFile]);
    if (commit.error) {
      this.unstage(relativeFile);
      return { error: `could not commit ${this.shelfName}/${relativeFile}: ${commit.error}` };
    }
    return {};
  }

  hasUncommittedChanges(relativeFile: string): boolean {
    const result = spawnSync("git", ["-C", this.shelfPath, "status", "--porcelain", "--", relativeFile], { encoding: "utf8" });
    return Boolean(result.error) || result.status !== 0 || result.stdout.trim() !== "";
  }

  /** Puts the index entry of a file back to its last commit, or removes it when it has none. */
  private unstage(relativeFile: string): void {
    if (this.git(["reset", "--quiet", "--", relativeFile]).error) {
      this.git(["rm", "--cached", "--quiet", "--", relativeFile]);
    }
  }

  /** Runs Git in the shelf and returns its error output with the shelf path left out. */
  private git(args: string[]): { error?: string } {
    const result = spawnSync("git", ["-C", this.shelfPath, ...args], { encoding: "utf8" });
    if (!result.error && result.status === 0) return {};
    const output = (result.stderr || result.stdout || "").trim() || (result.error ? "git could not run" : `git exited with ${result.status}`);
    return { error: this.withoutPaths(output.split("\n").slice(0, 5).join(" ")) };
  }

  private withoutPaths(text: string): string {
    const paths = [this.shelfPath];
    try {
      paths.push(realpathSync(this.shelfPath));
    } catch {
      // The shelf path does not resolve; its plain form is enough.
    }
    let clean = text;
    for (const path of paths.sort((left, right) => right.length - left.length)) {
      clean = clean.split(path).join(`<shelf ${this.shelfName}>`);
    }
    return clean;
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
