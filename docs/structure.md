# Library structure

The Library is the knowledge catalog of Nautilus. It holds short, approved entries about what the owner has learned: concepts, how-tos, spike results, reference facts, troubleshooting notes, contacts, meetings, and snippets. Any coding agent can use it, for example Pi or Claude.

The Library keeps results, not working material. Investigations happen in `nautilus-sonar`. Their sources, drafts, and reviews stay there, and the Library entry links back to the spike.

## Terms

See the [Nautilus Library glossary](../GLOSSARY.md) for the terms used here.

## Layout

```
${XDG_CONFIG_HOME:-~/.config}/nautilus-library/   # this machine's config folder, never committed
├── shelves.json              # the shelf registry
└── shelves.json.sync-state.json  # each shelf's last sync attempt

nautilus-library/
├── src/
│   ├── domain/               # entry rules, parsing, validation, queries, and transitions
│   ├── commands/             # use cases and ports
│   └── adapters/             # file, Git, and CLI adapters
├── scripts/library.ts        # command entry point
├── templates/                # entry and project-document templates, starter tags.toml
├── tests/                    # tests by layer; fakes/ holds the in-memory fakes, each with a contract suite
├── docs/adr/
├── package.json              # scripts: format, format:check, lint, typecheck, test, check
├── tsconfig.json             # strict, with the stricter flags in CONTRIBUTING.md
├── .oxlintrc.json            # Oxlint, type-aware
├── .prettierrc.json          # Prettier, print width 120; .prettierignore beside it
├── .git-blame-ignore-revs    # format-only commits that git blame skips
├── .agents/skills/library/SKILL.md
└── .agents/skills/engineering/  # shared engineering skills, linked from .claude/skills/

<shelf-path>/                 # separate Git repository with a remote, outside the Library root
├── entries/<id>.md
└── tags.toml
```

- An ID is lowercase kebab-case, for example `node-setup`. The file name is the ID.
- Each shelf stores its entries flat in `<shelf-path>/entries/`. Changing an entry's type does not move its file.
- The shelf registry, `shelves.json`, holds a format `version` and, for each shelf name, its absolute `path` and its `remote` URL. There is one per machine, outside the Library checkout. A missing file means no shelves are registered, and an invalid one fails with `external`.
- The sync state next to it records when each shelf last tried to sync. It belongs to this machine only.
- A shelf never lies inside the Library root: `shelf create` and `shelf clone` refuse such a path with `refused`, and `library shelf list` flags a registered shelf that does.

## Code structure

The core is `src/domain/` and `src/commands/`. It defines ports for the shelf registry, the sync state, the clock, the shelf store, and Git. Whether a shelf is due for a sync is a pure rule in the core; the entry point reads the environment. Adapters in `src/adapters/` handle files, Git, and the CLI; only `src/adapters/git-cli.ts` starts processes, and `src/adapters/files.ts` tells a missing file from other file-system errors. `scripts/library.ts` wires the adapters to the command use cases. See [rule VI](../CONSTITUTION.md#vi-the-core-does-no-io).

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
| `type` | yes | `concept`, `how-to`, `spike`, `reference`, `troubleshooting`, `contact`, `meeting`, or `snippet`. |
| `summary` | yes | One line that says what the entry answers. `find` prints it, so it must be useful on its own. |
| `status` | yes | `draft`, `approved`, or `archived`. |
| `reviewed` | when approved | Date of the latest approval, for example `2026-11-10`. |
| `systems` | no | Lowercase kebab-case system IDs. |
| `repositories` | no | Lowercase kebab-case repository IDs. |
| `externals` | no | Lowercase kebab-case external IDs. |
| `tags` | no | Topic tags from the entry's shelf `tags.toml`. |
| `sonar` | no | ID of the Sonar spike an entry came from. Used mainly by `spike` entries. |
| `replaced-by` | no | ID of the entry that replaces an archived one. |
| `contacts` | no | IDs of `contact` entries on the same shelf, for the people the entry concerns. Allowed on every type. |
| `date` | on meetings | Date of the meeting, for example `2026-11-16`. Only on `meeting` entries. |
| `attendees` | no | Names of people at the meeting who have no contact entry, in free text. Only on `meeting` entries. |
| `created` | no | Date the draft was written, in `YYYY-MM-DD` form. Existing entries may omit it. |
| `origin` | no | `agent` when an agent wrote the draft without being asked. Otherwise absent. |

Entries link to other entries on the same shelf with ordinary relative Markdown links, for example `[Node setup](node-setup.md)`. A link to an entry on another shelf is an error.

### Types and sections

| Type | Sections |
| --- | --- |
| `concept` | What it is · How it works · Related |
| `how-to` | Goal · Prerequisites · Steps · Check |
| `spike` | Question · Answer · Evidence · Limits |
| `reference` | Facts · Source |
| `troubleshooting` | Symptom · Cause · Fix |
| `contact` | Role · Reach · Ask about |
| `meeting` | Topics · Decisions · Actions |
| `snippet` | Purpose · Code · Notes |

Each section is a second-level heading with exactly this name. A `spike` entry summarizes its key sources under *Evidence* in a few lines, so it can be read without opening Sonar.

- A `contact` is about one person. Its title is the person's name, and *Ask about* lists what to ask them. Contact details are personal data, so they stay on the owner's local shelves, which have no remote unless the owner adds one. [ADR 0003](adr/0003-contacts-live-in-the-library.md) records why contacts live in the Library and not in `nautilus-charts`.
- A `meeting` records one meeting on its `date`. People with a contact entry go in `contacts`; others go in `attendees`.
- A `snippet` holds reusable code or a command under *Code*, in a fenced code block that opens and closes with ```` ``` ```` or `~~~`. An indented code block or a fence that is never closed does not count.

### Project-document templates

`templates/CONSTITUTION.template.md` and `templates/CONTRIBUTING.template.md` are starting points for another repository's `CONSTITUTION.md` and `CONTRIBUTING.md`. They are not entries and not entry templates. The Library provides them as one of its responsibilities under [rule IV](../CONSTITUTION.md#iv-the-library-stays-within-its-responsibilities). `library` commands and `check` never read them; copy one into a repository and fill it in there.

### Length

Keep an entry under about 150 lines. Split a larger topic into linked entries.

### Tags

Each shelf's `tags.toml` holds its allowed topic tags, each with a short meaning. These are topics such as `auth`, `deployment`, or `testing`. Tags on one shelf do not apply to another shelf. They are separate from the repository tags in `nautilus-charts`.

```toml
setup = "Installing or configuring tools."
testing = "Testing software and systems."
```

## Statuses

| Status | Meaning |
| --- | --- |
| `draft` | Written by an agent and not yet confirmed. Findable, but marked as unconfirmed. |
| `approved` | Confirmed by the owner on the `reviewed` date. |
| `archived` | No longer valid. The file stays. `find` hides it unless `--all` or `--status archived` is given. `replaced-by` points to a newer entry when there is one. |

## Approval

Only the owner approves, as [Rule I](../CONSTITUTION.md#i-only-the-owner-approves) requires.

1. An agent drafts an entry with `library add`, which sets `status: draft`.
2. Drafts wait in the review queue. The agent may offer the owner a review of the drafts it wrote. The owner reviews the queue whenever they ask; `library list --status draft` lists the drafts.
3. After the owner approves an entry, the agent runs `library approve <id>`. It sets `status: approved` and `reviewed` to the current date, and commits on the entry's shelf. The command cannot tell whether the owner approved; the `library` skill asks first.
4. Drafts that were not approved stay drafts. `library list --status draft` shows them for a later review.

### Changes to approved entries

Small fixes do not need a new approval. A small fix is a typo, a wording change that keeps the meaning, formatting, or a broken link. `library edit --small-fix` keeps the entry's status and commits `✏️ fix(library): small fix in <id>`.

Any change in meaning sets the entry back to `draft` and needs a new approval: `library edit` without `--small-fix` and `library retype` set an approved entry to `draft` and keep its `reviewed` date. Re-approving with `library approve` sets a new `reviewed` date.

### Staleness

`library list --stale [months]` shows approved entries whose `reviewed` date is older than the given number of months, by default 6. Re-approving an entry after checking it clears it from the list. Meetings never go stale: a meeting records what happened on its date, so `--stale` never lists a `meeting` entry.

## The `library` command

`bin/library.js` is the `library` command. It is plain JavaScript: it checks the running Node version against `engines` in `package.json` before it loads the rest of the Library, then runs `scripts/library.ts`, the TypeScript entry point over `src/`, which wires the adapters to the commands. Node 26 or later runs the TypeScript files directly by stripping their types. The README shows how to [install the command](../README.md#setup) and how to [run it from a checkout](../README.md#development-setup). `npm run format` rewrites the code and JSON files with Prettier; `npm run lint` runs Oxlint; `npm run typecheck` runs `tsc --noEmit`; `npm test` runs the `node:test` tests; and `npm run check` runs the Prettier check, Oxlint, the type check, the tests, and `library check`. It uses no runtime dependencies unless one is needed. It prints compact text by default. `--json` prints JSON for other modules.

| Command | Purpose |
| --- | --- |
| `find [text]` | Find entries by text in the ID, title, and summary: an entry matches when each word of the text occurs in one of them, in any order, ignoring case, also inside a longer word. Archived entries are left out unless `--all` or `--status archived` is given. Filters: `--type`, `--system`, `--repo`, `--external`, `--tag`, `--status`, `--contact <id>`, `--all`, and `--shelf <name>`. `--contact <id>` finds the entries whose `contacts` field names the ID. Prints `<shelf>/<id> · type · status · summary`. With `--json`, each entry has `id`, `shelf`, `type`, `status`, `summary`, `title`, `created`, and `origin`; `created` and `origin` are `null` when the entry has none. |
| `show <id>` | Show an entry. A bare ID must be unique; use `<shelf>/<id>` when it is not. `--shelf <name>` narrows the search. `--section <name>` prints only that section and the frontmatter. |
| `list` | List entries across shelves. `--status <status>` filters by status. `--stale [months]` lists stale approved entries. `--shelf <name>` narrows the list. `--origin agent` lists only agent-written drafts. `--sort created` puts entries without a date first, then sorts oldest first and breaks ties by qualified ID. With `--json`, each entry has the same fields as in `find`, including `created` and `origin`. |
| `check` | Validate each shelf on its own. `--shelf <name>` narrows the check. [What check reports](#what-check-reports) lists the findings. |
| `shelf list` | List shelf names, entry counts, status, whether each has a remote, and each shelf's path, and print a warning line for each shelf whose path is the Library root or lies inside it. `--json` prints `name`, `entries`, `status`, `has_remote`, and `inside_library_root` for each shelf, and never a path. |
| `shelf create <name> --path <path> --remote <url>` | Create a shelf at `<path>`, or take the Git repository already there, register it with its remote, set the remote as `origin`, and push. The path and remote are required. A relative path resolves against the current directory, and the registry stores the absolute path. A path that is the Library root or lies inside it is refused. If the starter-tags commit fails, it exits 4 with an `external` error and removes its setup; for a missing Git identity, set `git config user.name` and `git config user.email`. |
| `shelf clone <name> --path <path> --remote <url>` | Clone the remote into `<path>` and register the shelf. A path that is not empty is refused. |
| `shelf remote <name> <url>` | Record or replace a registered shelf's remote and set it as the shelf repository's `origin`. |
| `shelf sync [<name>]` | Sync one shelf, or every shelf with a remote. With `--json`, it prints `shelves`, each with `name` and `synced`. See [Sync](#sync). |
| `describe` | Describe the module, its error codes, and its commands. Use `--json`; see [the `describe` format](#the-describe-format). |
| `--version` | Print `library <version>`, or with `--json` `{"module": "library", "version": "<version>"}`. |

The write commands change one entry or the tags of one shelf. Each validates the result with the `check` rules of that shelf before it writes, and writes nothing when there are errors. Each write replaces the file atomically, then commits only that file on the shelf and leaves other changes on the shelf alone. After the commit, it syncs only that shelf. Every write command takes `--shelf <name>` and `--json`. Every write names its shelf: `add` and `tag add` need `--shelf <name>` and fail with `usage` without it; the other commands find the entry as `show` does, by `<shelf>/<id>`, `--shelf`, or an ID that only one shelf has. Content comes from stdin.

| Command | Purpose | Refuses | Commit message |
| --- | --- | --- | --- |
| `add <type> <id> --shelf <name> [--origin agent]` | Read a whole entry from stdin, set the type and `status: draft`, remove `reviewed`, and set `created` to today. Set `origin: agent` only with `--origin agent`. | An existing ID on the shelf, an ID that is not lowercase kebab-case, or an unsupported origin. | `📝 docs(library): draft <id>` |
| `edit <id> [--section <name>] [--small-fix]` | Replace the whole entry, or one section's content, from stdin. An approved entry becomes a `draft` and keeps `reviewed`; `--small-fix` keeps the status. | An archived entry, an unknown section, and a whole-entry edit that changes the type. | `📝 docs(library): change <id>`, or `✏️ fix(library): small fix in <id>` with `--small-fix` |
| `retype <id> <type> [--date <YYYY-MM-DD>]` | Read the new title and sections from stdin, keep the other frontmatter, and set the new type and `status: draft`. Drop `date` and `attendees` when the new type is not `meeting`. A new meeting takes its date from `--date`. | An archived entry, an unchanged type, a new meeting without `--date`, `--date` for another type, and a `contact` that other entries on its shelf name in `contacts`. | `📝 docs(library): retype <id> as <type>` |
| `approve <id>` | Set `status: approved` and `reviewed` to today. Re-approving sets a new date. | An archived entry and an entry that fails the check. | `📝 docs(library): approve <id>` |
| `archive <id> [--replaced-by <id>]` | Set `status: archived` and, when given, `replaced-by`. | An entry that is already archived, and a replacement that is not on the same shelf or is archived. | `📝 docs(library): archive <id>` |
| `tag add <name> <meaning> --shelf <name>` | Append `<name> = "<meaning>"` to the shelf's `tags.toml`, keeping all existing text. | A name that is not lowercase kebab-case, an existing name, and an empty meaning. | `📝 docs(library): add tag <name>` |

A write command prints `<shelf>/<id> · <status>`, or with `--json` an object with `shelf`, `id`, and `status`; `tag add` prints the tag name and `added`. It never prints a path. Refusals and validation errors write nothing. Empty stdin, a missing shelf, an unknown or ambiguous entry ID, or invalid arguments stop the command before anything is written. When the commit fails after the write, the command keeps the file and fails with `not-committed`, which names the failed commit and its reason. A write that changes nothing writes and commits nothing. Failures use the [error codes](#errors-and-exit-codes).

### What check reports

`check` reports:

- File names that are not kebab-case IDs, and files in `<shelf>/entries/` that are not Markdown.
- Missing or unknown frontmatter fields, an invalid type or status, an empty summary, and a `reviewed` date that is missing on an approved entry.
- A `created` date that is not a valid `YYYY-MM-DD` calendar date, or an `origin` other than `agent`.
- Missing or unknown sections for the entry's type, and a missing title.
- A `meeting` without a `date`, a `date` that is not a `YYYY-MM-DD` calendar date, and `date` or `attendees` on another type.
- A `snippet` whose *Code* section holds no fenced code block.
- System, repository, and external IDs that are not lowercase kebab-case.
- `contacts` IDs that are not lowercase kebab-case, that name no entry on the same shelf, or that name an entry that is not a `contact`.
- Tags that are not in that shelf's `tags.toml`.
- Relative links to entries that do not exist, a `replaced-by` that names no entry, and `replaced-by` on an entry that is not archived.
- Entries longer than about 150 lines, as warnings.
- Missing or non-Git shelves, and a warning when no shelf is registered.

Like every read, `check` also prints the sync warnings of [Sync](#sync).

`sonar` IDs are not checked until `nautilus-sonar` defines its structure.

### Errors and exit codes

Every failure has an error code; callers branch on the code, never on the message. The error object, the categories and their exit codes, and the shared codes follow the [command-line contract](conventions.md#errors-and-exit-codes) of the shared conventions. For example, with `--json`:

```json
{"error": {"code": "ambiguous-entry", "message": "ambiguous entry ID \"node-setup\"; use one of: work/node-setup, private/node-setup", "details": {"matches": ["work/node-setup", "private/node-setup"]}}}
```

An unexpected error is `external` with the message `command failed` and no details, so that no store path leaves the Library ([rule V](../CONSTITUTION.md#v-the-library-is-reached-only-through-its-commands)). `check` with errors is not a failure of the command: it prints its report and exits with 3. The Library's codes:

| Code | Category | Exit | When | `details` |
| --- | --- | --- | --- | --- |
| `usage` | usage | 1 | An unknown command, a missing or invalid argument or option, a write that names no shelf, an invalid `LIBRARY_READ_SYNC_INTERVAL_MS`, or empty stdin. | — |
| `ambiguous-entry` | usage | 1 | More than one shelf has the bare entry ID. | `matches`: the qualified IDs |
| `not-found` | not found | 2 | An unknown section. | `shelf`, `id` |
| `entry-not-found` | not found | 2 | No entry has the ID. | `id`, only when it is a valid ID |
| `shelf-not-found` | not found | 2 | An unknown or missing shelf. | `shelf` when it is known, `registered` for an unknown shelf |
| `refused` | refused | 3 | A rule refuses the command, for example an archived entry, an existing ID, or an existing shelf name. | `shelf`, `id`, `errors` for a write |
| `invalid-entry` | refused | 3 | The entry fails the `check` rules of its shelf; nothing was written. | `shelf`, `id`, `errors` |
| `external` | external | 4 | Git, a file, or the shelf registry failed, or an unexpected error. | — or `shelf` |
| `not-committed` | external | 4 | The entry or tag is written, but the commit failed. | `shelf`, `id`, `status` |
| `unsupported-runtime` | external | 4 | The running Node is below `engines` in `package.json`. | `required`, `running` |

### The `describe` format

`library describe --json` prints the contract in the [`describe` format](conventions.md#the-describe-format) of the shared conventions, with `library` as the module. The global options `--json`, `--help`, and `--version` follow the [shared global options](conventions.md#global-options); the Library reads `--help` only as the first argument, so that it stays usable as a value, such as a tag's meaning.

### Versions

The version in `package.json` is the version of this contract. [CONTRIBUTING.md](../CONTRIBUTING.md#versions) states when it changes and the tag step after the merge.

## The `library` skill

`.agents/skills/library/SKILL.md` tells agents how to:

- Run the `library` command from any repository, and ask the owner to install it when it is missing.
- Offer `shelf create <name> --path <path> --remote <url>` on first use when no shelf is registered, with a name, a folder outside the Library root, and a private remote from the owner, or `shelf clone` for a shelf that already has a remote.
- Search before capture, choose the entry type, and confirm the shelf for a requested draft.
- Capture on the agent's own initiative as a trial, only when sure of the shelf, and mark the draft with `origin: agent`.
- Review drafts shelf by shelf, in the order `shelf list` shows, oldest first, and apply the owner's choice to each entry.
- Remind the owner once per session when drafts are more than 14 days old.
- Change entries with `edit` and `retype`, and use `--small-fix` only for small fixes.
- Approve with `approve`, archive with `archive`, and add tags with `tag add`.

The skill writes only through these commands. It never approves on its own. Approving, archiving outside a draft review, and adding a tag need the owner's confirmation.

## Git

The Library checkout holds the tool: scripts, templates, docs, and skills. Each shelf is a separate Git repository with its own entries, tags, history, and remote. The shelf registry, `shelves.json` in the Library's config folder, maps shelf names to absolute paths and remotes; it belongs to the machine, not to the checkout, so replacing or moving the checkout keeps it. The owner decides where shelves live; the Library has no default location. Only the text output of `library shelf list` shows shelf paths; no `--json` output carries one.

A shelf never lies inside the Library root: `shelf create` and `shelf clone` refuse such a path with `refused`, and `library shelf list` flags a registered shelf that does. The flagged shelf stays usable.

Set up the first shelf with a name, a path, and a remote. Create an empty private repository on your Git host first; the Library does not create remote repositories. A relative path resolves against the current directory. For example, with shelves kept in `~/library/` (an example, not a required layout):

```bash
library shelf create example --path ~/library/example --remote <url>
```

This creates `~/library/example/`, its Git repository, `entries/`, and starter `tags.toml`, commits the starter tags with `🎉 chore(library): start shelf <name>`, sets the remote as `origin`, pushes, and registers the shelf. Use `library shelf list` to inspect registered names, entry counts, status, remotes, and paths. Use `--shelf <name>` with `find`, `list`, `show`, or `check` to select one shelf. On another machine, `library shelf clone` sets up the same shelf from its remote.

`shelf create` creates only missing parts when the path is not already a Git repository. It never overwrites a file. A path that already has its own Git repository is only registered and connected. If the starter-tags commit fails, the command names the Git cause, exits 4, and removes only the setup it created. Set `git config user.name` and `git config user.email` when Git reports a missing identity. For a shelf left half set up by an older version, remove its folder and run `shelf create` again. The write commands commit their own changes on the shelf. If a write commit fails, the change stays written, and the owner commits it on the shelf by hand.

Keep every shelf remote private: a shelf can hold contacts, which are personal data.

### Sync

The Library syncs a shelf with its remote's `origin` by Git alone:

- A read (`find`, `show`, `list`, `check`, `shelf list`) first syncs each shelf it reads that has a remote and whose last sync attempt is older than the interval: 15 minutes, or the milliseconds in `LIBRARY_READ_SYNC_INTERVAL_MS`, where `0` syncs on every read. An invalid value fails with `usage`.
- A write syncs only the shelf it changed, after its commit.
- `shelf sync [<name>]` syncs one shelf, or every shelf with a remote, at once.

A sync fast-forwards the shelf from its remote, then pushes local commits. It never merges, rebases, or pushes with force. When a pull is not a fast-forward, a push is rejected, or Git or the network fails, the command prints a warning that names the shelf, keeps the local data, and still succeeds; a write keeps its local commit. Resolve a diverged shelf with Git by hand.

A shelf without a remote still works. Every command that uses it prints a warning that names the shelf and `library shelf remote <name> <url>`, until a remote is set.

### Upgrading from 1.x

Library 1.x kept the registry in the ignored `local/shelves.toml` in the checkout, with a default shelf. When `shelves.json` is missing and `local/shelves.toml` exists, the first `library` command copies its shelves into `shelves.json` without a remote, drops the default shelf, and prints one warning that names the new file. After that the Library never reads `local/shelves.toml` again.

## Not in version 1

- Moving existing research from other projects.
- Attachments such as diagrams or files.
- Checking `sonar` IDs.

## Open points

- How Sonar hands a finished spike to the Library.
- Agents capturing on their own is a trial. Four weeks after this change is merged, count `origin: agent` drafts that were approved against those that were archived. The owner then decides whether to keep, limit, or drop unrequested drafts.
