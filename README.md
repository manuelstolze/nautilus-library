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

The Library holds short, approved entries about what the owner has learned: concepts, how-tos, spike results, reference facts, and troubleshooting notes. Entries can refer to systems, repositories, and externals by ID.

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

- One Markdown file per entry in `data/entries/`. The file name is the ID, in lowercase kebab-case.
- Each entry starts with frontmatter, then a title and the sections of its type. `templates/` holds one template per type.
- An agent writes an entry as a `draft`. Only the owner approves it, which sets `status: approved` and the `reviewed` date.
- Topic tags come from `data/tags.toml`.
- `data/` is a separate local Git repository that the Library ignores, so the tool can be shared without your entries.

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

Ask an agent, for example Pi or Claude, from this repository. The `library` skill handles the request:

- "What do we know about `<topic>`?" finds matching entries and reads only the sections needed.
- "Write down how to `<task>`" drafts an entry from its type's template and runs `library check`.
- "Show the drafts" lists drafts awaiting review. The agent approves an entry only after you confirm it.
- "Archive `<id>`" asks first, and points to a newer entry when there is one.

Or run the script directly from the Library root:

```bash
npm run --silent library -- find [text]   # filters: --type, --system, --repo, --external, --tag, --status, --all
npm run --silent library -- show <id> [--section <name>]
npm run --silent library -- list [--status <status>] [--stale [months]]
npm run --silent library -- check
npm run --silent library -- init
```

Find prints one line per entry. Add `--json` when another tool reads a result. Commit entries and tag changes in the data repository with `git -C data`.

## Requirements

| Needs | Without it |
| --- | --- |
| Node 26 or later | The `library` script does not run. The Markdown entries stay readable. |
| Git | `init` cannot create the `data/` repository, and approvals cannot be committed. |

## Setup

```bash
cd "$NAUTILUS_HOME/nautilus-library"
npm ci
npm run library -- init
npm run check
```

`init` runs `git init data`, creates `data/entries/`, and copies the starter tags from `templates/tags.toml`. It creates only what is missing, never overwrites a file, and does not commit. Commit the starter tags once:

```bash
git -C data add tags.toml
git -C data commit -m "Add starter tags"
```

The Library starts empty. Ask the `library` skill to draft entries, or write them from `templates/`. `data/` has no remote, so back it up yourself, for example in a private repository.

Skills live in `.agents/skills/`. For Claude Code, link them into the ignored `.claude/skills/`:

```bash
mkdir -p .claude/skills
for skill in .agents/skills/library .agents/skills/engineering/*; do
  ln -sfn "../../$skill" ".claude/skills/$(basename "$skill")"
done
```

## Rules

[CONSTITUTION.md](CONSTITUTION.md) holds the Library's mandatory rules, including what the Library is and is not responsible for.

## More

- [docs/structure.md](docs/structure.md): entry fields, types, statuses, approval, and the `library` script in detail.
- [CONSTITUTION.md](CONSTITUTION.md): the mandatory rules.
- [CONTRIBUTING.md](CONTRIBUTING.md): how to change the Library.
