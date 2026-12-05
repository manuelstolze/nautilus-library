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
- Contact details are personal data. They stay on your local shelves, which have no remote unless you add one.
- A shelf is a separate local Git repository. The ignored `local/shelves.toml` file maps shelf names to absolute paths. A shelf can be anywhere on disk outside the Library root.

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
- "Show the drafts" reviews them shelf by shelf, default shelf first and oldest draft first. You choose whether to approve, edit, retype, archive, or skip each one.
- The agent may draft useful knowledge on its own as a trial. It marks each such draft for review.
- "Archive `<id>`" asks first, and points to a newer entry when there is one.

Or run the `library` command yourself, from any folder:

```bash
library find [text] [--shelf <name>]   # filters: --type, --system, --repo, --external, --tag, --status, --contact, --all
library show <id|shelf/id> [--section <name>] [--shelf <name>]
library list [--status <status>] [--stale [months]] [--shelf <name>] [--origin agent] [--sort created]
library check [--shelf <name>]
library shelves [--json]
library init <name> <path> [--default]
library add <type> <id> [--shelf <name>] [--origin agent] < entry.md
library edit <id|shelf/id> [--section <name>] [--small-fix] [--shelf <name>] < content.md
library retype <id|shelf/id> <type> [--date <YYYY-MM-DD>] [--shelf <name>] < body.md
library approve <id|shelf/id> [--shelf <name>]
library archive <id|shelf/id> [--replaced-by <id>] [--shelf <name>]
library tag add <name> <meaning> [--shelf <name>]
library describe --json   # every command, its options and output, and every error code
library --version         # add --json for {"module": "library", "version": "…"}
```

Find and list print qualified IDs such as `work/node-setup`. Add `--json` when another tool reads a result; JSON keeps `id` bare and adds `shelf`. A bare ID works with `show` when it occurs on one shelf. Use `<shelf>/<id>` when it is not unique. Each line in `shelves` reports the shelf name, default status, entry count, and Git status; with `--json`, `inside_library_root` says whether the shelf lies inside the Library root. No command prints a shelf path.

`add`, `edit`, `retype`, `approve`, `archive`, and `tag add` write entries and tags. Each checks the result first and writes nothing when there are errors. It then commits only the file it changed on its shelf and prints `<shelf>/<id> · <status>`. Content comes from stdin. `edit --small-fix` keeps an entry's status; other edits and `retype` set an approved entry back to `draft`. See [docs/structure.md](docs/structure.md#the-library-command) for refusals and commit messages.

With `--json`, a failure prints `{"error": {"code", "message", "details"}}` and exits with 1 for a usage error, 2 for not found, 3 for a refusal, and 4 for an external failure; [docs/structure.md](docs/structure.md#errors-and-exit-codes) lists the codes. `check` with errors prints its report and exits with 3.

## Requirements

| Needs | Without it |
| --- | --- |
| Node 26 or later | The `library` command stops with the error code `unsupported-runtime`. The Markdown entries stay readable. |
| Git | `init` cannot create a shelf, and the write commands cannot commit on it. |

## Setup

```bash
cd "$NAUTILUS_HOME/nautilus-library"
npm ci
mkdir -p ~/.local/bin
ln -sf "$PWD/bin/library.js" ~/.local/bin/library
library --version
library init private ~/library/example   # example path; any folder outside the Library root
npm run check
```

The link puts the `library` command on `PATH` when `~/.local/bin` is on it, whichever Node version nvm has active; do not use `npm link`. Link it once per machine. The command runs with plain Node and works from any folder.

`init <name> <path>` creates a shelf at `<path>` and registers its absolute path in the ignored `local/shelves.toml`. The path is required, and a relative path resolves against the current directory. A shelf never lies inside the Library root: `init` refuses such a path, and `library shelves` warns about a registered shelf that does. The first shelf becomes the default. Use `--default` to choose another default. It creates a Git repository, `entries/`, and starter `tags.toml` only when needed. It never overwrites a file and does not commit. A shelf that already has its own Git repository is only registered.

Use `library shelves` to see shelf names, entry counts, and status. Use `--shelf <name>` on `find`, `list`, `show`, and `check` to limit a command to one shelf. The commands never print shelf paths.

The Library starts empty. Ask the `library` skill to draft entries, or pipe an entry written from `templates/` to `add`. Each shelf has no remote by default, so back it up yourself.

Skills live in `.agents/skills/`. Claude Code uses the tracked relative links in
`.claude/skills/`. To add a link for a new skill, run this from the repository root:

```bash
ln -s ../../.agents/skills/<path> .claude/skills/<name>
```

On Windows, enable symlinks before cloning. Turn on Developer Mode and run
`git config --global core.symlinks true`. Otherwise, Git checks each link out as a
text file.

To use the Library skill from any repository, link it for Claude and Pi at user level:

```bash
cd "$NAUTILUS_HOME/nautilus-library"
mkdir -p ~/.claude/skills ~/.agents/skills
ln -sfn "$PWD/.agents/skills/library" ~/.claude/skills/library
ln -sfn "$PWD/.agents/skills/library" ~/.agents/skills/library
```

These user-level links include only the Library skill. Keep the engineering skills linked only in this project.

## Rules

[CONSTITUTION.md](CONSTITUTION.md) holds the Library's mandatory rules, including what the Library is and is not responsible for.

## More

- [docs/getting-started.md](docs/getting-started.md): a first shelf, a first draft, its approval, and a backup remote.
- [docs/structure.md](docs/structure.md): entry fields, types, statuses, approval, and the `library` script in detail.
- [CONSTITUTION.md](CONSTITUTION.md): the mandatory rules.
- [CONTRIBUTING.md](CONTRIBUTING.md): how to change the Library.
- [GLOSSARY.md](GLOSSARY.md): the terms the Library uses.
