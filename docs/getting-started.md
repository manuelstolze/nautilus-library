# Getting started

This guide takes you from a cloned Library to a first approved entry on a shelf that is backed up to a remote. It takes about ten minutes. The [README](../README.md) is the reference for every command; [structure.md](structure.md) has the details.

You need Node 26 or later and Git.

## 1. Install and link the command

From the Library root, install the dependencies and link the `library` command into `~/.local/bin`:

```bash
cd "$NAUTILUS_HOME/nautilus-library"
npm ci
mkdir -p ~/.local/bin
ln -sf "$PWD/bin/library.js" ~/.local/bin/library
library --version
```

`library --version` prints `library <version>`. If the shell does not find `library`, add `~/.local/bin` to your `PATH`. Do not use `npm link`.

## 2. Create your first shelf

A shelf is a separate local Git repository that holds entries and topic tags. You choose where it lives: `init` needs a name and a path, and the path must lie outside the Library root. A relative path resolves against the current directory. This example keeps shelves in `~/library/`; any folder outside the Library root works:

```bash
library init private ~/library/private
library shelves
```

`init` creates the shelf at `~/library/private/` with an `entries/` folder and a starter `tags.toml`, and registers its absolute path in the ignored `local/shelves.toml`. The first shelf becomes the default shelf. A path that is the Library root or lies inside it is refused.

## 3. Write a first draft

An entry is a Markdown file: frontmatter of simple `key: value` lines, a `#` title, and the `##` sections of its type. Pipe it to `add` with its type and ID:

```bash
library add how-to node-setup <<'ENTRY'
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

`add` checks the entry, sets `status: draft` and `created` to today, and commits the file on the shelf. It prints `private/node-setup · draft`. Tags must come from the shelf's `tags.toml`. The `library` skill lists every type, its sections, and the frontmatter fields, so an agent can write entries for you.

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

## 5. Back up the shelf

A shelf has no remote, so nothing leaves your machine until you add one. Create an empty private repository on your Git host, then add it to the shelf and push:

```bash
git -C ~/library/private remote add origin <url>
git -C ~/library/private push -u origin HEAD
```

Use the path you gave `init`. Keep the remote private: a shelf can hold contacts, which are personal data. Push again whenever you want a fresh backup; the `library` commands commit but never push.

## Next steps

- Run `library check` to validate every shelf.
- Link the `library` skill at user level, as the README's Setup section shows, so agents in any repository can find and draft entries.
- Read [structure.md](structure.md) for the types, statuses, and commands in detail.
