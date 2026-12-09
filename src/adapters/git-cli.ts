import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { GitRepository } from "../commands/ports.ts";
import { isMissingFile } from "./files.ts";

/** Git's environment for commands that reach a remote: it fails instead of asking for credentials. */
const NON_INTERACTIVE = { ...process.env, GIT_TERMINAL_PROMPT: "0" };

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
    } catch (error) {
      if (isMissingFile(error)) return false;
      throw error;
    }
  }

  commit(relativeFile: string, message: string): { error?: string } {
    const label = this.label(relativeFile);
    const add = this.git(["add", "--", relativeFile], relativeFile);
    if (add.error) return { error: `could not stage ${label}: ${add.error}` };
    const commit = this.git(
      ["commit", "--quiet", "--only", "-m", message, "--", relativeFile],
      relativeFile,
      false,
      true,
    );
    if (commit.error) {
      this.unstage(relativeFile);
      return { error: `could not commit ${label}: ${commit.error}` };
    }
    return {};
  }

  hasUncommittedChanges(relativeFile: string): boolean {
    const result = spawnSync("git", ["-C", this.shelfPath, "status", "--porcelain", "--", relativeFile], {
      encoding: "utf8",
    });
    return Boolean(result.error) || result.status !== 0 || result.stdout.trim() !== "";
  }

  /** Puts the index entry of a file back to its last commit, or removes it when it has none. */
  private unstage(relativeFile: string): void {
    if (this.git(["reset", "--quiet", "--", relativeFile]).error) {
      this.git(["rm", "--cached", "--quiet", "--", relativeFile]);
    }
  }

  /** Gives a file a label that does not expose its path into the shelf. */
  private label(relativeFile: string): string {
    if (relativeFile === "tags.toml") return `tags for shelf ${this.shelfName}`;
    if (relativeFile.startsWith("entries/") && relativeFile.endsWith(".md")) {
      return `${this.shelfName}/${relativeFile.slice("entries/".length, -".md".length)}`;
    }
    return `shelf ${this.shelfName}`;
  }

  setRemote(url: string): { error?: string } {
    const exists = spawnSync("git", ["-C", this.shelfPath, "remote", "get-url", "origin"], { encoding: "utf8" });
    const action = !exists.error && exists.status === 0 ? "set-url" : "add";
    const result = this.git(["remote", action, "origin", url]);
    return result.error ? { error: `could not set the remote of shelf ${this.shelfName}: ${result.error}` } : {};
  }

  fetchFastForward(): { error?: string } {
    const fetched = this.git(["fetch", "--quiet", "origin"], undefined, true);
    if (fetched.error) return { error: `could not reach the remote of shelf ${this.shelfName}: ${fetched.error}` };
    const branch = this.branch();
    if (!branch) return { error: `shelf ${this.shelfName} is not on a branch` };
    const upstream = `refs/remotes/origin/${branch}`;
    if (this.git(["rev-parse", "--verify", "--quiet", upstream]).error) return {};
    const merged = this.git(["merge", "--ff-only", "--quiet", upstream]);
    if (merged.error) {
      return {
        error: `shelf ${this.shelfName} cannot fast-forward to its remote: the shelf and its remote have diverged, or local changes are in the way; nothing was merged`,
      };
    }
    return {};
  }

  push(): { error?: string } {
    const branch = this.branch();
    if (!branch) return { error: `shelf ${this.shelfName} is not on a branch` };
    if (this.git(["rev-parse", "--verify", "--quiet", "HEAD"]).error) return {};
    const pushed = this.git(
      ["push", "--quiet", "--set-upstream", "origin", `refs/heads/${branch}:refs/heads/${branch}`],
      undefined,
      true,
    );
    return pushed.error ? { error: `could not push shelf ${this.shelfName}: ${pushed.error}` } : {};
  }

  clone(url: string): { error?: string; notEmpty?: boolean } {
    if (existsSync(this.shelfPath) && readdirSync(this.shelfPath).length > 0) {
      return { error: `the path of shelf ${this.shelfName} is not empty`, notEmpty: true };
    }
    try {
      mkdirSync(dirname(this.shelfPath), { recursive: true });
    } catch {
      // Any failure to create the parent folder is reported as the command's error.
      return { error: `could not create shelf ${JSON.stringify(this.shelfName)}` };
    }
    const result = spawnSync("git", ["clone", "--quiet", "--", url, this.shelfPath], {
      encoding: "utf8",
      env: NON_INTERACTIVE,
    });
    if (result.error || result.status !== 0) {
      const output = (result.stderr || "").trim().split("\n").slice(0, 5).join(" ") || "git clone failed";
      return { error: `could not clone shelf ${this.shelfName}: ${this.withoutPaths(output)}` };
    }
    return {};
  }

  /** The current branch, also when it has no commit yet, or nothing when HEAD is detached. */
  private branch(): string | undefined {
    const result = spawnSync("git", ["-C", this.shelfPath, "symbolic-ref", "--quiet", "--short", "HEAD"], {
      encoding: "utf8",
    });
    if (result.error || result.status !== 0) return undefined;
    return result.stdout.trim() || undefined;
  }

  /**
   * Runs Git in the shelf and returns its error output with store paths left out.
   * A `remote` command never prompts for credentials, so it fails instead of waiting.
   */
  private git(args: string[], relativeFile?: string, remote = false, englishOutput = false): { error?: string } {
    const environment = remote ? NON_INTERACTIVE : process.env;
    const result = spawnSync("git", ["-C", this.shelfPath, ...args], {
      encoding: "utf8",
      ...(remote || englishOutput ? { env: { ...environment, ...(englishOutput ? { LC_ALL: "C" } : {}) } } : {}),
    });
    if (!result.error && result.status === 0) return {};
    const output =
      (result.stderr || result.stdout || "").trim() ||
      (result.error ? "git could not run" : `git exited with ${result.status}`);
    const clean = this.withoutPaths(output.split("\n").slice(0, 5).join(" "));
    return { error: relativeFile ? clean.replaceAll(relativeFile, this.label(relativeFile)) : clean };
  }

  private withoutPaths(text: string): string {
    const paths = [this.shelfPath];
    try {
      paths.push(realpathSync(this.shelfPath));
    } catch (error) {
      // A missing shelf path does not resolve; its plain form is enough.
      if (!isMissingFile(error)) throw error;
    }
    let clean = text;
    for (const path of paths.sort((left, right) => right.length - left.length)) {
      clean = clean.split(path).join(`<shelf ${this.shelfName}>`);
    }
    return clean;
  }

  removeRepository(): { error?: string } {
    try {
      rmSync(resolve(this.shelfPath, ".git"), { recursive: true, force: true });
      return {};
    } catch (error) {
      // Any other removal failure is reported without exposing the shelf path.
      if (isMissingFile(error)) return {};
      return { error: `could not remove the Git repository of shelf ${this.shelfName}` };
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
      // Any failure to create the parent folder is reported as the command's error.
      return { created: false, error: `could not create shelf ${JSON.stringify(this.shelfName)}` };
    }
    const result = spawnSync("git", ["init", "--quiet", this.shelfPath], { encoding: "utf8" });
    if (result.error || result.status !== 0) {
      return {
        created: false,
        error: `could not initialize shelf ${JSON.stringify(this.shelfName)} as a Git repository`,
      };
    }
    return { created: true };
  }
}
