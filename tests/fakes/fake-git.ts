import type { GitRepository } from "../../src/commands/ports.ts";

export class FakeGit implements GitRepository {
  isRepositoryCalls = 0;
  initCalls = 0;
  initError?: string;
  commitError?: string;
  readonly commits: Array<{ file: string; message: string }> = [];

  constructor(public repository = true) {}

  isRepository(): boolean {
    this.isRepositoryCalls += 1;
    return this.repository;
  }

  init(): { created: boolean; error?: string } {
    this.initCalls += 1;
    if (this.initError) return { created: false, error: this.initError };
    this.repository = true;
    return { created: true };
  }

  commit(relativeFile: string, message: string): { error?: string } {
    if (this.commitError) return { error: this.commitError };
    this.commits.push({ file: relativeFile, message });
    return {};
  }
}
