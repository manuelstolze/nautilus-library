<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/nautilus/lockup-dark.svg">
    <img src="brand/nautilus/lockup.svg" alt="Nautilus" height="120">
  </picture>
</p>

<hr/>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/lockup-dark.svg">
    <img src="brand/lockup.svg" alt="Nautilus library" height="80">
  </picture>
</p>

The Library holds short, approved entries about what the owner has learned: concepts, how-tos, spike results, reference facts, troubleshooting notes, contacts, meetings, and snippets. Entries can refer to systems, repositories, and externals by ID, and name the contacts they concern.

## Service map

```mermaid
flowchart LR
    Bridge[nautilus-bridge]
    Sonar[nautilus-sonar]
    Library[(nautilus-library)]

    Bridge -.->|looks up knowledge| Library
    Sonar -.->|stores spike results| Library
```

The Bridge looks up knowledge in the Library while it specifies a change, and works without it. Sonar is planned to hand its spike results to the Library. The Library depends on no other module and knows nothing about them.

## Entries

| Type | Holds | Sections |
| --- | --- | --- |
| `concept` | What something is | What it is · How it works · Related |
| `how-to` | How to do something | Goal · Prerequisites · Steps · Check |
| `spike` | The result of an investigation | Question · Answer · Evidence · Limits |
| `reference` | Facts to look up | Facts · Source |
| `troubleshooting` | A problem and its fix | Symptom · Cause · Fix |
| `contact` | A person and what to ask them about; the title is their name | Role · Reach · Ask about |
| `meeting` | A dated record of one meeting | Topics · Decisions · Actions |
| `snippet` | Reusable code or a command and its purpose | Purpose · Code · Notes |

- Each shelf stores one Markdown file per entry in `<shelf-path>/entries/`. The file name is the ID, in lowercase kebab-case.
- Each entry starts with frontmatter, then a title and the sections of its type. `templates/` holds one entry template per type.
- `templates/CONSTITUTION.template.md` and `templates/CONTRIBUTING.template.md` are project-document templates: starting points for another repository's `CONSTITUTION.md` and `CONTRIBUTING.md`. The Library provides them under [rule IV](CONSTITUTION.md#iv-the-library-stays-within-its-responsibilities); `library` commands and `check` do not read them.
- An agent writes an entry as a `draft`. Only the owner approves it, which sets `status: approved` and the `reviewed` date.
- Each shelf has its own `tags.toml`. Tags on one shelf do not apply to another shelf.
- Any entry can name people in `contacts`, a list of IDs of `contact` entries on its own shelf. A `meeting` needs a `date`, such as `2026-11-16`, and names people without a contact entry in `attendees`. Meetings never go stale. A snippet's *Code* section holds a fenced code block.
- Contact details are personal data. A shelf is pushed to its remote, so keep every shelf remote private.
- A shelf is a separate Git repository with a remote that the Library keeps in sync. The shelf registry, `shelves.json` in the Library's config folder (`${XDG_CONFIG_HOME:-~/.config}/nautilus-library/`), maps shelf names to absolute paths and remotes, once per machine. A shelf can be anywhere on disk outside the Library root.

```markdown
---
type: how-to
summary: Install Node on a new machine and check that the Library tools run.
status: approved
reviewed: 2026-11-10
repositories: nautilus-library
tags: setup
---

# Set up Node

## Goal
...
```

## Use

Ask an agent, for example Pi or Claude, from any repository after linking the `library` skill as described in Setup. The skill handles the request:

- "What do we know about `<topic>`?" finds matching entries and reads only the sections needed.
- "Write down how to `<task>`" drafts an entry from its type with `library add`.
- "Show the drafts" reviews them shelf by shelf, in the order `library shelf list` shows, and oldest draft first. You choose whether to approve, edit, retype, archive, or skip each one.
- The agent may draft useful knowledge on its own as a trial. It marks each such draft for review.
- "Archive `<id>`" asks first, and points to a newer entry when there is one.

Or run the `library` command yourself, from any folder:

```bash
library find [text] [--shelf <name>]   # filters: --type, --system, --repo, --external, --tag, --status, --contact, --all
                                      # matches every word of text, in any order; archived only with --all or --status archived
library show <id|shelf/id> [--section <name>] [--shelf <name>]
library list [--status <status>] [--stale [months]] [--shelf <name>] [--origin agent] [--sort created]
library check [--shelf <name>]
library shelf list [--json]
library shelf create <name> --path <path> --remote <url>
library shelf clone <name> --path <path> --remote <url>
library shelf remote <name> <url>
library shelf sync [<name>]
library add <type> <id> --shelf <name> [--origin agent] < entry.md
library edit <id|shelf/id> [--section <name>] [--small-fix] [--shelf <name>] < content.md
library retype <id|shelf/id> <type> [--date <YYYY-MM-DD>] [--shelf <name>] < body.md
library approve <id|shelf/id> [--shelf <name>]
library archive <id|shelf/id> [--replaced-by <id>] [--shelf <name>]
library tag add <name> <meaning> --shelf <name>
library describe --json   # every command, its options and output, and every error code
library --version         # add --json for {"module": "library", "version": "…"}
```

Find and list print qualified IDs such as `work/node-setup`. Add `--json` when another tool reads a result; JSON keeps `id` bare and adds `shelf`. A bare ID works with `show` when it occurs on one shelf. Use `<shelf>/<id>` when it is not unique. Each line in `shelf list` reports the shelf name, entry count, Git status, whether it has a remote, and its path; with `--json`, it has `has_remote` and `inside_library_root` and no path. No other command prints a shelf path.

`add`, `edit`, `retype`, `approve`, `archive`, and `tag add` write entries and tags. Every write names its shelf: `add` and `tag add` need `--shelf <name>`, and the other writes take `<shelf>/<id>`, `--shelf`, or an ID that only one shelf has. Each checks the result first and writes nothing when there are errors. It then commits only the file it changed on its shelf, pushes that shelf, and prints `<shelf>/<id> · <status>`. Content comes from stdin. `edit --small-fix` keeps an entry's status; other edits and `retype` set an approved entry back to `draft`. See [docs/structure.md](docs/structure.md#the-library-command) for refusals and commit messages.

With `--json`, a failure prints `{"error": {"code", "message", "details"}}` and exits with 1 for a usage error, 2 for not found, 3 for a refusal, and 4 for an external failure; [docs/structure.md](docs/structure.md#errors-and-exit-codes) lists the codes. `check` with errors prints its report and exits with 3.

## Requirements

| Needs | Without it |
| --- | --- |
| Node 26 or later | The `library` command stops with the error code `unsupported-runtime`. The Markdown entries stay readable. |
| Git | `shelf create` and `shelf clone` cannot set up a shelf, the write commands cannot commit on it, and no shelf syncs. |

## Setup

Install the `library` command with Homebrew from the Nautilus tap. First add the tap and run `brew trust` for it, as the [tap repository](https://github.com/manuelstolze/homebrew-nautilus) describes. Then install, and create your first shelf:

```bash
brew install manuelstolze/nautilus/nautilus-library
library --version
library shelf create example --path ~/library/example --remote git@github.com:<you>/library-example.git   # example path and remote
```

Update it with `brew upgrade nautilus-library`, and remove it with `brew uninstall nautilus-library`. The command works from any folder.

If you linked `library` into `~/.local/bin` earlier, remove that link before or after installing, so that it does not shadow the Homebrew command: `rm ~/.local/bin/library`.

`shelf create <name> --path <path> --remote <url>` creates a shelf at `<path>`, registers it with its remote in the shelf registry, sets the remote as the shelf repository's `origin`, and pushes. The path and the remote are required, and a relative path resolves against the current directory. A shelf never lies inside the Library root: `shelf create` refuses such a path, and `library shelf list` warns about a registered shelf that does. It creates a Git repository, `entries/`, and starter `tags.toml` only when needed, and commits the starter tags. It never overwrites a file. A path that already has its own Git repository is only registered and connected. The Library does not create the remote repository; create an empty private one on your Git host first.

If the starter-tags commit fails, `shelf create` exits 4 with an `external` error that names the Git cause, and removes the setup it created. If Git has no identity, set `git config user.name` and `git config user.email`. If an older version left a shelf half set up, remove its folder and run `shelf create` again.

On a second machine, `shelf clone <name> --path <path> --remote <url>` clones a shelf's remote into a new or empty folder and registers it. `shelf remote <name> <url>` records or replaces a shelf's remote and sets it as `origin`.

The Library keeps shelves in sync with Git. A read (`find`, `show`, `list`, `check`, `shelf list`) first syncs every shelf with a remote whose last sync attempt is older than 15 minutes; set `LIBRARY_READ_SYNC_INTERVAL_MS` to change the interval, or to `0` to sync on every read. A write syncs only the shelf it changed, after its commit. `shelf sync [<name>]` syncs at once. A sync fast-forwards from the remote and then pushes; it never merges, rebases, or pushes with force. When a sync fails, for example because the shelf and its remote have diverged, the command warns, keeps the local data, and still succeeds; resolve the shelf with Git by hand. A shelf without a remote still works, and every command that uses it warns until you run `shelf remote`.

Use `library shelf list` to see shelf names, entry counts, status, remotes, and paths. Use `--shelf <name>` on `find`, `list`, `show`, and `check` to limit a command to one shelf.

The Library starts empty. Ask the `library` skill to draft entries, or pipe an entry written from `templates/` to `add`.

### Upgrading from Library 1.x

Library 1.x kept the shelf registry in the ignored `local/shelves.toml` in the checkout. The first `library` command of 2.0.0 copies its shelves to `shelves.json` once, without remotes and without the default shelf, and prints one warning that names the new file. After that the old file is never read; you may delete it. Add a private remote to each shelf with `library shelf remote <name> <url>`, and name the shelf of every new entry and tag with `--shelf`.

Skills live in `.agents/skills/`. Claude Code uses the tracked relative links in
`.claude/skills/`. To add a link for a new skill, run this from the repository root:

```bash
ln -s ../../.agents/skills/<path> .claude/skills/<name>
```

On Windows, enable symlinks before cloning. Turn on Developer Mode and run
`git config --global core.symlinks true`. Otherwise, Git checks each link out as a
text file.

### Use the skill in every session

To have the `library` skill in every session, whatever folder it starts in, link it at user level once on each machine, for Claude and Pi:

```bash
mkdir -p ~/.claude/skills ~/.agents/skills
ln -sfn "$(brew --prefix)/opt/nautilus-library/libexec/.agents/skills/library" ~/.claude/skills/library
ln -sfn "$(brew --prefix)/opt/nautilus-library/libexec/.agents/skills/library" ~/.agents/skills/library
```

The links survive upgrades: Homebrew's `opt` path always points at the installed version. `ln -sfn` also replaces an older link to a checkout.

For development, point the same links at a checkout instead. Run this from the checkout's root:

```bash
mkdir -p ~/.claude/skills ~/.agents/skills
ln -sfn "$PWD/.agents/skills/library" ~/.claude/skills/library
ln -sfn "$PWD/.agents/skills/library" ~/.agents/skills/library
```

Only the `library` skill is linked at user level. The repository's engineering skills stay project skills.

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

## Rules

[CONSTITUTION.md](CONSTITUTION.md) holds the Library's mandatory rules, including what the Library is and is not responsible for.

## More

- [docs/getting-started.md](docs/getting-started.md): a first shelf, a first draft, its approval, and a backup remote.
- [docs/structure.md](docs/structure.md): entry fields, types, statuses, approval, and the `library` script in detail.
- [CONSTITUTION.md](CONSTITUTION.md): the mandatory rules.
- [CONTRIBUTING.md](CONTRIBUTING.md): how to change the Library.
- [GLOSSARY.md](GLOSSARY.md): the terms the Library uses.
