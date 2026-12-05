---
status: accepted
---

# Shelves register in a config file, with remotes and sync

Each machine keeps its shelf registry in `shelves.json` in the Library's config folder, `${XDG_CONFIG_HOME:-~/.config}/nautilus-library/`, instead of the ignored `local/shelves.toml` inside the Library checkout. The old registry was lost whenever the checkout was replaced or moved, shelves had no remote, and setting up a shelf on a second machine was manual. The registry now survives the checkout, every shelf records a remote, and the Library keeps shelves in sync with Git: a read fast-forwards each shelf whose last sync attempt is older than an interval, and a write pushes only the shelf it changed. A sync never merges, rebases, or force-pushes; a failure warns and keeps the local data.

There is no default shelf: a write names its shelf with `--shelf` or a qualified or unique ID. The text output of `library shelf list` shows each shelf's path so the owner can see where shelves are; its `--json` output never carries a path, so no path reaches another module.

This replaces two parts of [ADR 0002](0002-knowledge-lives-on-independent-shelves.md): the registry in `local/shelves.toml`, and the consequences that a shelf has no remote unless the owner adds one and that commands never print a shelf path. The rest of ADR 0002 stands.

## Considered options

- **Keep the registry in `local/`, or keep TOML at the new location.** Rejected: `local/` goes with the checkout, and a JSON file needs no parser beyond the standard library to write.
- **Optional remotes, or refusing commands until a remote is set.** Rejected: optional remotes leave shelves without a backup, and refusing commands would break the upgrade. A shelf migrated without a remote works and warns until one is set.
- **Push on writes only.** Rejected: a second machine would not see changes until it wrote itself.
- **Keep a default shelf.** Rejected: one rule for every write is simpler, and a write to the wrong shelf is hard to notice.
- **Paths in both the text and JSON output, or in neither.** Rejected: JSON is the contract other modules read, and the owner still needs to find shelves.

## Consequences

- Upgrading copies the shelves from `local/shelves.toml` once, without a remote and without the default; the old file is never read again.
- A shelf can hold contacts, so its remote must be private.
- A due read contacts every shelf remote; the interval and the sync state keep that rare, and a failure only warns.
- `library init`, `library shelves`, and `--default` are gone; `library shelf list|create|clone|sync|remote` replaces them, as a major release.
