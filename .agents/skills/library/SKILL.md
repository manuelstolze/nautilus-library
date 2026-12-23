---
name: library
description: Find, draft, review, update, and archive knowledge entries in the Nautilus Library. Use when an agent needs stored knowledge or changes a Library entry.
---

# Library

Use this skill when you need knowledge stored in the Nautilus Library. The Library holds short entries about concepts, procedures, investigation results, reference facts, troubleshooting, contacts, meetings, and snippets.

## Run the Library

Run every Library command with this form, from any working directory:

```sh
library <command> [arguments]
```

If `library` is not found, stop and ask the owner to install it with `brew install manuelstolze/nautilus/nautilus-library`, after adding and trusting the tap as the [tap repository](https://github.com/manuelstolze/homebrew-nautilus) describes. `library describe --json` lists every command and error code.

When a command fails, it writes nothing unless the error says otherwise. With `--json`, read the error's `code`, not its message:

- `ambiguous-entry`: run the command again with one of the qualified IDs in `details.matches`.
- `entry-not-found` or `shelf-not-found`: check the ID or shelf with `find` or `shelf list`.
- `usage` from a write that names no shelf: run it again with `--shelf <name>`.
- `refused` or `invalid-entry`: fix the cause that `details.errors` names, or report it to the owner.
- `not-committed`: the entry is written but not committed. Tell the owner, who commits it on the shelf by hand.
- `unsupported-runtime`: tell the owner which Node version the command needs.

A `WARNING:` line is not a failure. When it names a shelf whose sync failed, the command still succeeded and the local shelf is unchanged; tell the owner, who resolves the shelf with Git. When it says a shelf has no remote, tell the owner once per session that `library shelf remote <name> <url>` adds one.

## First use

Run `shelf list` to see the registered shelves. If there are none, offer to create one with `shelf create <name> --path <path> --remote <url>`, and ask the owner for the shelf name, its folder, and the URL of an empty private repository on their Git host before running it. The Library does not create the remote repository. The folder must lie outside the Library root; a relative path resolves against the current directory. When the owner already has the shelf on another machine, offer `shelf clone <name> --path <path> --remote <url>` instead. Do not create or clone a shelf without the owner's name, folder, and remote. Tell the owner to keep the remote private, because a shelf can hold contacts.

## Find and read

Search all shelves before drafting or changing an entry:

```sh
library find <text>
```

Find returns the entries whose ID, title, or summary contain every word of the text, in any order, also inside a longer word. It searches all shelves by default. Each result names its shelf and uses a qualified ID such as `work/node-setup`. Narrow results with `--type`, `--system`, `--repo`, `--external`, `--tag`, `--status`, `--contact <id>`, or `--shelf <name>`. Archived entries are left out unless you use `--all` or `--status archived`. Add `--json` when another tool must read the result.

Read a result with `show <id>`. Use `<shelf>/<id>` if the bare ID is not unique. Read one section with `show <id> --section <section-name>`. Use the exact section name. Read the full entry only when its other sections are needed.

## Write an entry

Choose the entry type and write its required sections. Ask the owner only when no type fits. These rules are the whole format; `library add` and `library edit` reject an entry that breaks them.

### Frontmatter

An entry starts with frontmatter between two `---` lines:

- Write one simple `key: value` line per field. Do not use nested YAML, quotes, or multi-line values.
- Write a list as comma-separated values on one line, such as `tags: setup, testing`. A YAML list (`- item` lines) is rejected.
- There is no `title` field. The title is the entry's first `#` heading.
- Write IDs for systems, repositories, and externals in lowercase kebab-case.

| Field | Required | Applies to | Meaning |
| --- | --- | --- | --- |
| `type` | yes | every type | One of the eight types below. |
| `summary` | yes | every type | One line that says what the entry answers, useful on its own. |
| `status` | yes | every type | `draft`, `approved`, or `archived`. Write `draft`; only Library commands change it. |
| `reviewed` | when approved | `approved` entries | Date of the latest approval. `approve` sets it. |
| `created` | no | every type | Date the draft was written, `YYYY-MM-DD`. `add` sets it. |
| `origin` | no | drafts | `agent` for an unrequested draft. `add --origin agent` sets it. |
| `systems` | no | every type | System IDs. |
| `repositories` | no | every type | Repository IDs. |
| `externals` | no | every type | External IDs. |
| `tags` | no | every type | Topic tags from the target shelf's tags. |
| `contacts` | no | every type | IDs of `contact` entries on the same shelf. |
| `sonar` | no | mainly `spike` | ID of the Sonar spike the entry came from. |
| `date` | yes for meetings | `meeting` only | Date of the meeting, `YYYY-MM-DD`. |
| `attendees` | no | `meeting` only | Names of people without a contact entry, in free text. |
| `replaced-by` | no | `archived` entries | ID of the entry on the same shelf that replaces it. `archive --replaced-by` sets it. |

### Title and sections

After the frontmatter, write the title as the first `#` heading. Then write each section of the type as a second-level heading (`## Name`) with exactly the listed name, in this order:

| Type | Sections |
| --- | --- |
| `concept` | What it is, How it works, Related |
| `how-to` | Goal, Prerequisites, Steps, Check |
| `spike` | Question, Answer, Evidence, Limits |
| `reference` | Facts, Source |
| `troubleshooting` | Symptom, Cause, Fix |
| `contact` | Role, Reach, Ask about |
| `meeting` | Topics, Decisions, Actions |
| `snippet` | Purpose, Code, Notes |

A missing section or a section with another name is an error. Keep an entry under about 150 lines. Link only to entries on the same shelf, with relative links such as `[Node setup](node-setup.md)`.

### Rules for some types

- `meeting`: one meeting. It needs `date` in `YYYY-MM-DD` form. People with a contact entry go in `contacts`; others go in `attendees`.
- `snippet`: put the reusable code or command under *Code* in a fenced code block that opens and closes with ```` ``` ```` or `~~~`. An indented block or an unclosed fence does not count.
- `contact`: one person, named in this session. The title is the person's name, and *Ask about* lists what to ask them. Contact details are personal data, so they stay on the owner's shelves and their private remotes.
- `spike`: summarize the key sources under *Evidence* in a few lines.

### Example

A complete minimal entry:

```markdown
---
type: how-to
summary: Install Node on a new machine and check that it runs.
status: draft
repositories: nautilus-library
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
```

## Capture on request

When the owner asks to capture knowledge:

1. Search all shelves for the topic and read likely matches.
2. If an entry already covers the topic, propose an `edit` instead of a duplicate draft.
3. Confirm the target shelf with the owner. There is no shelf to fall back on: every new entry names its shelf.
4. Choose the type and write the entry as [Write an entry](#write-an-entry) describes. Use tags from the target shelf. Add system, repository, or external IDs in lowercase kebab-case when they apply.
5. Pipe the complete entry to `add <type> <id> --shelf <name>`. The command sets `status: draft` and `created` to today's date. Leave the entry as a draft.

Example, with the entry from [Write an entry](#write-an-entry):

```sh
library add how-to node-setup --shelf work <<'ENTRY'
---
type: how-to
summary: Install Node on a new machine and check that it runs.
status: draft
...
ENTRY
```

## Capture on your own (trial)

You may write an unrequested draft when the session produces reusable knowledge worth keeping. Search all shelves first. Do not draft when an existing entry already covers the topic; propose an `edit` instead.

Draft on your own only when you are sure which shelf fits, such as when one shelf is registered or the session clearly names a shelf. If you are unsure, ask the owner where to put it or drop the idea. Write with `add --shelf <name> --origin agent` and announce each draft in one line, such as: Drafted `work/vpn-reset` for the review queue.

Write at most three unrequested drafts per session. Never draft from secrets or credentials. Draft a contact only for a person named in the session. Leave every draft for the owner to review.

## Review drafts

When the owner asks to review drafts, review shelf by shelf. Run `shelf list` and review the shelves in the order shown. On each shelf, list drafts oldest first:

```sh
library list --status draft --shelf <name> --sort created
```

Entries without `created` come first. Then entries appear from oldest to newest, with qualified ID breaking date ties. For each draft, use `show <shelf>/<id>`. Show its qualified ID, summary, and sections. Say whether `origin: agent` marks it as an unrequested draft. Ask the owner to approve, edit, retype, archive, or skip it.

Apply the owner's choice to that draft before moving to the next one:

- **Approve:** run `approve <id>` after the owner chooses approve.
- **Edit:** get the replacement text, then run `edit <id>` or `edit <id> --section <name>`.
- **Retype:** get the new type and its title and sections, then run `retype <id> <type>`. Add `--date <YYYY-MM-DD>` for a meeting.
- **Archive:** run `archive <id>` after the owner chooses archive. Add `--replaced-by <id>` only for a replacement on the same shelf.
- **Skip:** make no change and continue later.

At the end, report the number approved, changed, retyped, archived, and skipped. Unapproved drafts stay in the review queue.

## Queue reminder

When this skill runs, check the review queue once per session. Run `list --status draft --sort created --json` and read each entry's `created` field from that result. Count drafts whose valid date is more than 14 days old. Mention the number to the owner once, then remember that the reminder was given for this session. Do not count drafts whose `created` is `null` or not a valid date.

## Change, approve, archive, and tag

Find and read an entry before changing it. Use a qualified ID when needed. Keep changes within the owner's request.

- To change one section, pipe its new content to `edit <id> --section <name>`.
- To replace an entry, pipe the full entry, including frontmatter, to `edit <id>`. It cannot change the type.
- To change the type, pipe the new title and sections, without frontmatter, to `retype <id> <type>`. A contact that another entry on its shelf names cannot be retyped.
- Use `edit --small-fix` only for a typo, wording that keeps the meaning, formatting, or a broken link.
- Only the owner approves. Run `approve <id>` only after the owner chooses to approve that entry.
- Ask the owner before archiving outside a draft review. Use `--replaced-by <id>` only when a newer entry on the same shelf replaces it.
- Before adding a tag, check that no existing tag fits. Ask the owner to confirm the tag name and meaning, then run `tag add <name> <meaning> --shelf <name>`.

Write entries and tags only with Library commands. Each command checks the entry, writes nothing when there are errors, and commits only the changed file on its shelf. The commands keep `created` and `origin` through edits, retyping, approval, and archiving. Add `--json` when another tool must read a result. The commands never print shelf paths.
