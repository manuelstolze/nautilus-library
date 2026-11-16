# Library structure

The Library is the knowledge catalog of Nautilus. It holds short, approved entries about what the owner has learned: concepts, how-tos, spike results, reference facts, and troubleshooting notes. Any coding agent can use it, for example Pi or Claude.

The Library keeps results, not working material. Investigations happen in `nautilus-sonar`. Their sources, drafts, and reviews stay there, and the Library entry links back to the spike.

## Terms

**Entry**: One piece of knowledge in one Markdown file.

**Type**: The kind of entry. It decides the entry's sections.

**Approval**: The owner's explicit confirmation of an entry. Only the owner approves. Agents draft and edit, but never approve.

**Review date**: The date the owner last confirmed an entry. Approval sets it.

## Layout

```
nautilus-library/
├── data/                     # own Git repository, ignored by the Library
│   ├── entries/<id>.md
│   └── tags.toml
├── src/
│   ├── domain/               # entry rules, parsing, validation, and queries
│   ├── commands/             # use cases and ports
│   └── adapters/             # file, Git, and CLI adapters
├── scripts/library.ts        # command entry point
├── templates/                # one template per type, and starter tags.toml
├── tests/
├── docs/adr/
├── package.json
└── .agents/skills/library/SKILL.md
```

- An ID is lowercase kebab-case, for example `node-setup`. The file name is the ID.
- All entries sit flat in `data/entries/`. Changing an entry's type does not move its file.

## Code structure

The core is `src/domain/` and `src/commands/`. It defines the store and Git ports. Adapters in `src/adapters/` handle files, Git, and the CLI. `scripts/library.ts` wires the adapters to the command use cases. See [rule VI](../CONSTITUTION.md#vi-the-core-does-no-io).

## Entries

Each entry starts with frontmatter of simple `key: value` lines. List values are separated by commas. The title follows as the first heading, then the sections of its type.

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

| Field | Required | Meaning |
| --- | --- | --- |
| `type` | yes | `concept`, `how-to`, `spike`, `reference`, or `troubleshooting`. |
| `summary` | yes | One line that says what the entry answers. `find` prints it, so it must be useful on its own. |
| `status` | yes | `draft`, `approved`, or `archived`. |
| `reviewed` | when approved | Date of the latest approval, for example `2026-11-10`. |
| `systems` | no | Lowercase kebab-case system IDs. |
| `repositories` | no | Lowercase kebab-case repository IDs. |
| `externals` | no | Lowercase kebab-case external IDs. |
| `tags` | no | Topic tags from `data/tags.toml`. |
| `sonar` | no | ID of the Sonar spike an entry came from. Used mainly by `spike` entries. |
| `replaced-by` | no | ID of the entry that replaces an archived one. |

Entries link to each other with ordinary relative Markdown links, for example `[Node setup](node-setup.md)`.

### Types and sections

| Type | Sections |
| --- | --- |
| `concept` | What it is · How it works · Related |
| `how-to` | Goal · Prerequisites · Steps · Check |
| `spike` | Question · Answer · Evidence · Limits |
| `reference` | Facts · Source |
| `troubleshooting` | Symptom · Cause · Fix |

Each section is a second-level heading with exactly this name. A `spike` entry summarizes its key sources under *Evidence* in a few lines, so it can be read without opening Sonar.

### Length

Keep an entry under about 150 lines. Split a larger topic into linked entries.

### Tags

`data/tags.toml` holds the allowed topic tags, each with a short meaning. These are topics such as `auth`, `deployment`, or `testing`. They are separate from the repository tags in `nautilus-charts`.

```toml
setup = "Installing or configuring tools."
testing = "Testing software and systems."
```

## Statuses

| Status | Meaning |
| --- | --- |
| `draft` | Written by an agent and not yet confirmed. Findable, but marked as unconfirmed. |
| `approved` | Confirmed by the owner on the `reviewed` date. |
| `archived` | No longer valid. The file stays. `find` hides it unless `--all` is given. `replaced-by` points to a newer entry when there is one. |

## Approval

1. An agent drafts an entry with `status: draft`.
2. Before the session ends, the agent shows the owner the drafts it wrote and asks for approval.
3. After approval, the agent sets `status: approved` and `reviewed` to the current date, then commits in the `data/` repository.
4. Drafts that were not approved stay drafts. `library list --status draft` shows them for a later review.

### Changes to approved entries

Small fixes do not need a new approval. A small fix is a typo, a wording change that keeps the meaning, formatting, or a broken link. The commit message in `data/` names the fix, for example `✏️ fix(library): typo in node-setup`.

Any change in meaning sets the entry back to `draft` and needs a new approval. Re-approving sets a new `reviewed` date.

### Staleness

`library list --stale [months]` shows approved entries whose `reviewed` date is older than the given number of months, by default 6. Re-approving an entry after checking it clears it from the list.

## The `library` script

`scripts/library.ts` is the TypeScript entry point over `src/`. It follows the setup of `nautilus-charts`: Node 26 or later and ES modules. `npm run library -- <command>` runs it. `npm run typecheck` runs `tsc --noEmit`; `npm test` runs the `node:test` tests; and `npm run check` runs the type check, tests, and `library check`. It uses no runtime dependencies unless one is needed. It prints compact text by default. `--json` prints JSON for other modules.

| Command | Purpose |
| --- | --- |
| `find [text]` | Find entries by text in the ID, title, and summary. Filters: `--type`, `--system`, `--repo`, `--external`, `--tag`, `--status`, `--all`. Prints one line per entry: `id · type · status · summary`. |
| `show <id>` | Show an entry. `--section <name>` prints only that section, together with the frontmatter. |
| `list` | List entries. `--status <status>` filters by status. `--stale [months]` lists stale approved entries. |
| `check` | Validate the Library. |
| `init` | Set up the `data/` repository. Creates only what is missing. |

`check` reports:

- File names that are not kebab-case IDs, and files in `data/entries/` that are not Markdown.
- Missing or unknown frontmatter fields, an invalid type or status, an empty summary, and a `reviewed` date that is missing on an approved entry.
- Missing or unknown sections for the entry's type, and a missing title.
- System, repository, and external IDs that are not lowercase kebab-case.
- Tags that are not in `data/tags.toml`.
- Relative links to entries that do not exist, a `replaced-by` that names no entry, and `replaced-by` on an entry that is not archived.
- Entries longer than about 150 lines, as warnings.
- A `data/` folder that is missing or is not a Git repository, as warnings.

`sonar` IDs are not checked until `nautilus-sonar` defines its structure.

## The `library` skill

`.agents/skills/library/SKILL.md` tells agents how to:

- Find knowledge with `find` and `show --section` before reading whole entries.
- Draft an entry from its type's template and run `library check`.
- Ask the owner to approve the session's drafts before the session ends.
- Make small fixes, and set an entry back to `draft` when its meaning changes.
- Archive an entry, with `replaced-by` when a newer entry exists.

Archiving and approving always need the owner's confirmation.

## Git

The Library is a Git repository for the tool: scripts, templates, docs, and skills. It is not pushed yet.

### The `data/` repository

Everything that grows with use lives in `data/`: the entries and the topic tags. `data/` is a separate local Git repository without a remote. The Library ignores `data/` completely, so the tool can be shared without the data. Approvals, status changes, fixes to entries, and tag changes are commits in `data/`, and its history keeps every earlier version. A remote or backup for `data/` is not decided yet.

Set it up once in a new Library checkout:

```bash
npm run library -- init
```

`init` runs `git init data`, creates `data/entries/`, and copies the starter tags from `templates/tags.toml`. It creates only what is missing, never overwrites a file, and does not commit. Running it again changes nothing.

Commit from the Library root with `git -C data`, for example `git -C data add entries/node-setup.md` and `git -C data commit`.

## Not in version 1

- Moving existing research from other projects.
- Attachments such as diagrams or files.
- Script commands that write entries. `init` writes only the empty `data/` setup.
- Checking `sonar` IDs.

## Open points

- How Sonar hands a finished spike to the Library.
- How agents in other modules find the Library.
