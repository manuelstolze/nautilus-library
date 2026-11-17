---
name: library
description: Find, draft, review, update, and archive knowledge entries in the Nautilus Library. Use when an agent needs stored knowledge or changes a Library entry.
---

# Library

Use this skill when you need knowledge stored in the Nautilus Library. The Library holds short entries about concepts, procedures, investigation results, reference facts, troubleshooting, contacts, meetings, and snippets.

## Find and read

Run commands from the Library root:

```sh
npm run --silent library -- find <text>
```

Find searches all shelves by default. Each result names its shelf and uses a qualified ID such as `work/node-setup`. Narrow results with `--type`, `--system`, `--repo`, `--external`, `--tag`, `--status`, `--contact <id>`, or `--shelf <name>`. `--contact <id>` finds the entries that name a contact, such as the meetings with that person. Use `--all` to include archived entries. Add `--json` when another tool must read the result; JSON keeps `id` bare and adds `shelf`.

Read one result with `show <id>`. Use `<shelf>/<id>` if the bare ID is not unique. Read only one section with:

```sh
npm run --silent library -- show <id> --section <section-name>
```

Use the exact section name from the entry. Read the full entry only when its other sections are needed.

## How the write commands work

Write entries and tags only with the commands below. Never edit entry files or run Git on a shelf yourself. Run them from the Library root:

```sh
npm run --silent library -- <command> [arguments] [--shelf <name>] [--json]
```

Each command checks the result with the `check` rules of the entry's shelf and writes nothing when there are errors. It then lists the errors and exits with code 1; fix them and run the command again. After a successful write, it commits only the file it changed on the shelf and prints `<shelf>/<id> · <status>`. Exit code 2 means the command could not start: empty stdin, a missing or unknown shelf, or an unknown or ambiguous entry ID. If the command says the commit failed, the change is written but not committed; tell the owner the reason it gives.

Commands that take content read it from stdin, for example with a heredoc:

```sh
npm run --silent library -- add how-to node-setup <<'ENTRY'
---
type: how-to
summary: Install Node on a new machine.
status: draft
---

# Set up Node
...
ENTRY
```

## Draft an entry

1. Confirm the target shelf with the owner before drafting. Use the default shelf unless the owner names another shelf; `npm run --silent library -- shelves` lists them. If no shelf is registered, ask the owner to choose or create one. Ask the owner before using `npm run --silent library -- init <name>`. That command creates only missing parts and never overwrites a file.
2. Search for the topic and related entries first. Check all shelves so that the new entry will not repeat existing knowledge.
3. Start from the matching file in `templates/`: `concept.md`, `how-to.md`, `spike.md`, `reference.md`, `troubleshooting.md`, `contact.md`, `meeting.md`, or `snippet.md`. Keep the required section names and order. Add only the fields that apply. Use tags from that shelf; when a new tag is needed, see *Add a tag*. When the entry refers to systems, repositories, or externals, add their IDs in lowercase kebab-case.
   - Use `contact` for a person and what to ask them about, with the person's name as the title. Use `meeting` for one meeting's topics, decisions, and actions, with its `date` as `YYYY-MM-DD`. Use `snippet` for reusable code or a command, in a fenced code block under *Code*.
   - Name people who have a contact entry on the same shelf in `contacts`, on any type. Before naming one, check that the contact exists with `npm run --silent library -- find --type contact --shelf <name>`. On a meeting, name everyone else in `attendees`, in free text.
4. Pipe the whole entry to `add <type> <id>`, with a lowercase kebab-case ID and `--shelf <name>` when it is not the default shelf. The command sets `status: draft` and refuses an ID that already exists on the shelf.
5. Leave each new entry as a draft in the review queue. Offer the owner a review of the session's drafts. When the owner asks to review drafts, list them with `npm run --silent library -- list --status draft` and ask about each one. Leave each unapproved entry as a draft.

## Approve an entry

Only the owner can approve an entry. Run `approve <id>` only after the owner clearly approves that entry. The command sets `status: approved` and today's `reviewed` date, refuses an entry that fails the check, and commits the approval on the entry's shelf.

## Change an existing entry

Find and read the entry before you change it. Use `<shelf>/<id>` when a bare ID is ambiguous. Keep changes within the requested scope.

- To change one section, pipe its new content to `edit <id> --section <name>`.
- To change the whole entry, pipe the whole entry, frontmatter included, to `edit <id>`. It cannot change the type.
- To give an entry a new type, pipe the new title and the sections of that type, without frontmatter, to `retype <id> <type>`. Add `--date <YYYY-MM-DD>` when the new type is `meeting`. Leaving a meeting drops its `date` and `attendees`. A contact that other entries name cannot be retyped; the command lists those entries.

A small fix keeps the meaning: spelling, wording that does not change the meaning, formatting, or a broken link. Add `--small-fix` to `edit` only for such a fix. It keeps the entry's status, and an approved entry stays approved without a new approval.

Any other change is a change in meaning and needs the owner's approval. Run `edit` without `--small-fix`, or `retype`. The command sets an approved entry back to `draft`, and the entry waits in the review queue until the owner approves it.

## Archive an entry

Ask the owner to confirm before archiving. After confirmation, run `archive <id>`. Add `--replaced-by <id>` only when a newer entry on the same shelf replaces it; find and read the replacement first. Never archive an entry without the owner's confirmation.

## Add a tag

Each shelf has its own tags. Before adding a tag, check that no existing tag fits, and ask the owner to confirm the name and its meaning. After confirmation, run `tag add <name> "<meaning>"` with `--shelf <name>` when it is not the default shelf.
