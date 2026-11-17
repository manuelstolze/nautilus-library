import { commitMessage } from "../domain/commits.ts";
import { TAGS_FILE } from "../domain/entry.ts";
import { appendTag } from "../domain/tags.ts";
import type { LibraryEnvironment } from "./ports.ts";
import { commitWritten, refused, stopped, subject, writableShelf, type WriteResult } from "./write.ts";

/** Appends a tag to the named or default shelf's tags.toml, and commits it. */
export function addTag(
  environment: LibraryEnvironment,
  options: { name: string; meaning: string; shelf?: string },
): WriteResult {
  const target = writableShelf(environment, options.shelf);
  if (!target.shelf) return stopped(target.error!);
  const shelf = target.shelf;
  const about = subject(shelf.name, options.name);

  const tagErrors = shelf.snapshot.loadErrors.filter((error) => error.startsWith(`${shelf.name}/${TAGS_FILE}:`));
  if (tagErrors.length) return refused(about, tagErrors);
  const current = shelf.adapters.store.readTags();
  if (current.error) return refused(about, [current.error]);
  const appended = appendTag(current.text, options.name, options.meaning, shelf.snapshot.tags);
  if (!appended.ok) return refused(about, [appended.refusal]);

  const written = shelf.adapters.store.writeTags(appended.text);
  if (written.error) return refused(about, [written.error]);
  return commitWritten(shelf, TAGS_FILE, commitMessage("tag-add", options.name), { ...about, status: "added" }, []);
}
