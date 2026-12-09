import { commitMessage } from "../domain/commits.ts";
import { TAGS_FILE } from "../domain/entry.ts";
import { isShelfName, remoteProblem, validateShelfRegistration } from "../domain/shelf.ts";
import type { LibraryEnvironment } from "./ports.ts";
import { shelfFailure, type ShelfResult } from "./shelf-result.ts";
import { syncShelf } from "./sync-shelves.ts";

/**
 * Creates a shelf at a path and registers it with its remote: a Git repository, `entries/`,
 * and starter tags, only when the path holds no Git repository yet, never overwriting a file.
 * It sets the remote as `origin` and pushes. A failed push only warns.
 */
export function createShelf(
  environment: LibraryEnvironment,
  options: { name: string; path: string; remote: string },
): ShelfResult {
  const created: string[] = [];
  const label = JSON.stringify(options.name);
  const badRemote = remoteProblem(options.remote);
  if (badRemote) return shelfFailure(options.name, "usage", badRemote);
  const registry = environment.registry.read();
  const resolved = environment.registry.resolvePath(options.path);
  const invalid = validateShelfRegistration(options.name, resolved.path, registry, {
    insideLibrary: resolved.insideLibrary,
  });
  if (invalid) return shelfFailure(options.name, isShelfName(options.name) ? "refused" : "usage", invalid);

  const alreadyRegistered = registry.shelves.get(options.name)?.path === resolved.path;
  const failed = (message: string) => shelfFailure(options.name, "external", message, created, alreadyRegistered);
  const { store, git } = environment.openShelf(options.name, resolved.path);
  const warnings: string[] = [];
  if (!git.isRepository()) {
    const initialized = git.init();
    if (initialized.error) return failed(initialized.error);
    if (initialized.created) created.push(`Git repository for shelf ${label}`);

    const entries = store.createEntriesFolder();
    if (entries.error) return failed(entries.error);
    if (entries.created) created.push(`entries folder on shelf ${label}`);

    const tags = store.copyStarterTags();
    if (tags.error) return failed(tags.error);
    if (tags.created) {
      created.push(`starter tags for shelf ${label}`);
      const committed = git.commit(TAGS_FILE, commitMessage("start-shelf", options.name));
      if (committed.error) {
        const cause = missingGitIdentity(committed.error)
          ? `${committed.error}; set git config user.name and git config user.email`
          : committed.error;
        const leftovers: string[] = [];
        if (tags.created) {
          const tagsRemoved = store.removeStarterTags();
          if (tagsRemoved.error) leftovers.push(`starter tags: ${tagsRemoved.error}`);
        }
        if (entries.created) {
          const entriesRemoved = store.removeEntriesFolder();
          if (entriesRemoved.error) leftovers.push(`entries folder: ${entriesRemoved.error}`);
        }
        if (initialized.created) {
          const repositoryRemoved = git.removeRepository();
          if (repositoryRemoved.error) leftovers.push(`Git repository: ${repositoryRemoved.error}`);
        }
        return failed(
          leftovers.length ? `${cause}; cleanup failed, left behind: ${leftovers.join("; ")}` : cause,
        );
      }
    }
  }

  const connected = git.setRemote(options.remote);
  if (connected.error) return failed(connected.error);
  const registration = environment.registry.register(options.name, resolved.path, options.remote);
  if (registration.error) return failed(registration.error);
  warnings.push(...syncShelf(environment, options.name, git));
  return { shelf: options.name, created, alreadyRegistered, warnings, exitCode: 0 };
}

function missingGitIdentity(error: string): boolean {
  return /author identity unknown|unable to auto-detect email address|please tell me who you are/i.test(error);
}
