# Changelog

Changes to the Library's contract: its commands, options, `--json` fields, and error codes. [CONTRIBUTING.md](CONTRIBUTING.md#versions) sets the version rules.

## 0.1.5

Changed:

- `find <text>` returns an entry when each word of the text occurs in its ID, title, or summary, in any order, instead of only when the whole text occurs as one phrase.
- `find --status archived` returns the archived entries without `--all`, instead of nothing.

## 0.1.4

Changed:

- When the starter tags cannot be committed, `shelf create` exits 4 with an `external` error that names the Git cause and says to set `git config user.name` and `git config user.email`, instead of exiting 0 with a warning. It undoes what it created, so the owner can fix the cause and run the command again.

## 0.1.0

The version restarts at 0.1.0. This release follows 2.0.2 and is newer than the entries below, although its number is lower. The earlier numbers grew while Nautilus was private and say little about stability, so the Library stays at 0.x until the public release, which 1.0.0 marks. The old tags stay.

The restart changes no command, option, `--json` field, or error code. Only the reported version changes, so a caller that checks it must accept 0.1.

## 2.0.0

Removed:

- `library init` is removed; use `library shelf create`.
- `library shelves` is removed; use `library shelf list`.
- `--default` is removed, and so are the default shelf and the `default` field of the shelf list.

Changed:

- The shelf registry moves from the ignored `local/shelves.toml` in the Library root to `shelves.json` in `${XDG_CONFIG_HOME:-~/.config}/nautilus-library/`, one per machine. An invalid registry fails with `external`.
- Migration: when `shelves.json` is missing and `local/shelves.toml` exists, the first `library` command copies its shelves without a remote, drops the default, and prints one warning that names the new file. The old file is never read again.
- `library add` and `library tag add` require `--shelf <name>`; without it they fail with `usage`. `edit`, `retype`, `approve`, and `archive` take `<shelf>/<id>`, `--shelf`, or an ID that only one shelf has.
- Reads (`find`, `show`, `list`, `check`, `shelf list`) first sync each shelf with a remote whose last sync attempt is older than 15 minutes, or than `LIBRARY_READ_SYNC_INTERVAL_MS` milliseconds (`0`: every read). An invalid value fails with `usage`. A write syncs only its shelf after the commit. A sync only fast-forwards and pushes; a failure, or a shelf without a remote, prints a warning and the command still succeeds.
- `check` prints the sync warnings of its shelves.
- The `shelf-not-found` error no longer covers a missing default shelf.

Added:

- `library shelf list`: each shelf's name, entry count, status, `has_remote`, and `inside_library_root`. The text output also shows each shelf's path; `--json` never does.
- `library shelf create <name> --path <path> --remote <url>`: creates or takes a shelf, registers it with its remote, sets `origin`, commits the starter tags of a new shelf, and pushes. `--json` prints `shelf` and `created`.
- `library shelf clone <name> --path <path> --remote <url>`: clones a remote into a new or empty folder and registers it; a folder that is not empty is `refused`.
- `library shelf remote <name> <url>`: records or replaces a shelf's remote and sets it as `origin`. `--json` prints `shelf`.
- `library shelf sync [<name>]`: syncs one shelf or every shelf with a remote. `--json` prints `shelves`, each with `name` and `synced`.

## 1.2.0

- `library init <name> <path>` requires the shelf path. Without it, `init` fails with error code `usage`.
- A relative `<path>` resolves against the current directory. The shelf registry stores the absolute path.
- A shelf never lies inside the Library root. `init` refuses a path that is the Library root or lies inside it, `local/` included, after resolving `..` and symbolic links, with error code `refused`. Nothing is created or registered.
- `library shelves --json` adds `inside_library_root` to each shelf: whether its registered path is the Library root or lies inside it. The text output prints one warning line for each such shelf. The shelf stays usable.
- `library check` no longer warns about a `data/` folder in the Library root.
