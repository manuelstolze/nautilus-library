# Getting started

This guide takes you from installing the Library to a first approved entry on a shelf that is backed up to a remote. It takes about ten minutes. The [README](../README.md) is the reference for every command; [structure.md](structure.md) has the details.

You need Homebrew and Git. Homebrew installs the Node version that the command runs on.

## 1. Install the command

Install the `library` command with Homebrew from the Nautilus tap. First add the tap and run `brew trust` for it, as the [tap repository](https://github.com/manuelstolze/homebrew-nautilus) describes. Then install:

```bash
brew install manuelstolze/nautilus/nautilus-library
library --version
```

`library --version` prints `library <version>`. Update the command with `brew upgrade nautilus-library`, and remove it with `brew uninstall nautilus-library`.

If you linked `library` into `~/.local/bin` earlier, remove that link before or after installing, so that it does not shadow the Homebrew command: `rm ~/.local/bin/library`.

## 2. Create your first shelf

A shelf is a separate Git repository that holds entries and topic tags, with a remote that backs it up. First create an empty private repository on your Git host for it; the Library does not create remote repositories. Keep the remote private: a shelf can hold contacts, which are personal data.

You choose where the shelf lives: `shelf create` needs a name, a path, and the remote's URL, and the path must lie outside the Library root. A relative path resolves against the current directory. This example keeps shelves in `~/library/`; any folder outside the Library root works:

```bash
library shelf create example --path ~/library/example --remote <url>
library shelf list
```

`shelf create` creates the shelf at `~/library/example/` with an `entries/` folder and a starter `tags.toml`, commits the starter tags, sets the remote as the shelf's `origin`, and pushes. It registers the shelf's absolute path and remote in the shelf registry, `shelves.json` in `${XDG_CONFIG_HOME:-~/.config}/nautilus-library/`, which belongs to this machine and stays outside the Library checkout. A path that is the Library root or lies inside it is refused. `shelf list` shows each shelf with its path.

If the starter-tags commit fails, `shelf create` exits 4 with an `external` error that names the Git cause, and removes the setup it created. If Git has no identity, set `git config user.name` and `git config user.email`, then run the command again. If an older version left a shelf half set up, remove its folder and run `shelf create` again.

## 3. Write a first draft

An entry is a Markdown file: frontmatter of simple `key: value` lines, a `#` title, and the `##` sections of its type. Pipe it to `add` with its type and ID:

```bash
library add how-to node-setup --shelf example <<'ENTRY'
---
type: how-to
summary: Install Node on a new machine and check that it runs.
status: draft
tags: setup
---

# Set up Node

## Goal
Node 26 or later runs on the machine.

## Prerequisites
A shell with internet access.

## Steps
1. Install Node 26 with the system's package manager or a version manager.
2. Open a new shell.

## Check
`node --version` prints `v26` or later.
ENTRY
```

`add` needs the shelf with `--shelf`, as every new entry and tag does. It checks the entry, sets `status: draft` and `created` to today, commits the file on the shelf, and pushes the shelf. It prints `example/node-setup · draft`. Tags must come from the shelf's `tags.toml`. The `library` skill lists every type, its sections, and the frontmatter fields, so an agent can write entries for you.

## 4. Review and approve it

Drafts wait in the review queue until you approve them. List them and read the new one:

```bash
library list --status draft
library show node-setup
```

When the entry is right, approve it:

```bash
library approve node-setup
```

`approve` sets `status: approved` and `reviewed` to today, and commits on the shelf. Only you, the owner, approve entries ([rule I](../CONSTITUTION.md#i-only-the-owner-approves)); an agent runs `approve` only after you say so.

## 5. Keep the shelf in sync

The Library keeps the shelf and its remote in sync, so the remote is your backup. Each write pushes the shelf it changed. A read, such as `find` or `list`, first pulls each shelf whose last sync is older than 15 minutes; `LIBRARY_READ_SYNC_INTERVAL_MS` changes the interval, and `0` syncs on every read. To sync at once, run:

```bash
library shelf sync
```

A sync only fast-forwards and pushes; it never merges or pushes with force. If a sync fails, for example because the shelf and its remote both have new commits, the command warns, keeps your local data, and still succeeds. Resolve the shelf with Git by hand.

On another machine, clone the shelf into a new or empty folder:

```bash
library shelf clone example --path ~/library/example --remote <url>
```

## Next steps

- Run `library check` to validate every shelf.
- Link the `library` skill at user level, as the README's Setup section shows, so agents in any repository can find and draft entries.
- Read [structure.md](structure.md) for the types, statuses, and commands in detail.

## Development setup

To work on the Library, use a checkout. It needs Node 26 or later and Git.

```bash
git clone git@github.com:manuelstolze/nautilus-library.git
cd nautilus-library
npm ci
npm run check
node bin/library.js --version
```

Run the checkout's command with `node bin/library.js`. Where a tool that calls `library` supports a `NAUTILUS_*` override for the command, you can point it at the checkout instead. Do not put the checkout's command on `PATH`, by a link or with `npm link`: it would compete with the installed command.
