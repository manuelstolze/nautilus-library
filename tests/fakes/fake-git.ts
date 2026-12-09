import type { GitRepository } from "../../src/commands/ports.ts";

export class FakeGit implements GitRepository {
  isRepositoryCalls = 0;
  initCalls = 0;
  initError?: string;
  removeRepositoryError?: string;
  commitError?: string | undefined;
  readonly commits: Array<{ file: string; message: string }> = [];
  /** Files with uncommitted changes, for example after a failed commit. */
  readonly dirty = new Set<string>();
  readonly worktreeFiles = new Set<string>();
  /** The repository's `origin`, when it has one. */
  origin?: string;
  setRemoteError?: string;
  fetchError?: string;
  pushError?: string;
  cloneError?: string;
  /** Whether the shelf path already holds files, so a clone refuses it. */
  notEmpty = false;
  fetchCalls = 0;
  pushCalls = 0;
  readonly clones: string[] = [];

  repository: boolean;

  constructor(repository = true) {
    this.repository = repository;
  }

  isRepository(): boolean {
    this.isRepositoryCalls += 1;
    return this.repository;
  }

  removeRepository(): { error?: string } {
    if (this.removeRepositoryError) return { error: this.removeRepositoryError };
    this.repository = false;
    return {};
  }

  init(): { created: boolean; error?: string } {
    this.initCalls += 1;
    if (this.repository) return { created: false };
    if (this.initError) return { created: false, error: this.initError };
    this.repository = true;
    return { created: true };
  }

  commit(relativeFile: string, message: string): { error?: string } {
    if (this.commitError) {
      this.dirty.add(relativeFile);
      return { error: this.commitError };
    }
    this.dirty.delete(relativeFile);
    this.commits.push({ file: relativeFile, message });
    return {};
  }

  hasFile(relativeFile: string): boolean {
    return this.worktreeFiles.has(relativeFile);
  }

  hasUncommittedChanges(relativeFile: string): boolean {
    return this.dirty.has(relativeFile);
  }

  setRemote(url: string): { error?: string } {
    if (this.setRemoteError) return { error: this.setRemoteError };
    this.origin = url;
    return {};
  }

  fetchFastForward(): { error?: string } {
    this.fetchCalls += 1;
    if (this.origin === undefined) return { error: "the shelf has no remote" };
    return this.fetchError ? { error: this.fetchError } : {};
  }

  push(): { error?: string } {
    this.pushCalls += 1;
    if (this.origin === undefined && this.commits.length > 0) return { error: "the shelf has no remote" };
    return this.pushError ? { error: this.pushError } : {};
  }

  clone(url: string): { error?: string; notEmpty?: boolean } {
    if (this.notEmpty) return { error: "the path is not empty", notEmpty: true };
    if (this.cloneError) return { error: this.cloneError };
    this.clones.push(url);
    this.repository = true;
    this.origin = url;
    return {};
  }
}
