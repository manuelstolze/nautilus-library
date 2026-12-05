import { LibraryError, exitCodeOf } from "../domain/errors.ts";
import { isShelfName } from "../domain/shelf.ts";

/** The result of `shelf create`, `shelf clone`, and `shelf remote`. */
export type ShelfResult = {
  shelf: string;
  /** What the command created, such as the Git repository; never a path. */
  created: string[];
  /** Whether the shelf was already registered with the same path. */
  alreadyRegistered: boolean;
  warnings: string[];
  error?: LibraryError;
  exitCode: number;
};

/** A failed shelf command, with the shelf's name only when it is safe to print. */
export function shelfFailure(
  name: string,
  code: "usage" | "refused" | "external" | "shelf-not-found",
  message: string,
  created: string[] = [],
  alreadyRegistered = false,
): ShelfResult {
  const details = { ...(isShelfName(name) ? { shelf: name } : {}), created: [...created] };
  const error = new LibraryError(code, message, details);
  return { shelf: name, created, alreadyRegistered, warnings: [], error, exitCode: exitCodeOf(code) };
}
