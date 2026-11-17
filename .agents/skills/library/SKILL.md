---
name: library
description: Find, draft, review, update, and archive knowledge entries in the Nautilus Library. Use when an agent needs stored knowledge or changes a Library entry.
---

# Library

Use this skill when you need knowledge stored in the Nautilus Library. The Library holds short entries about concepts, procedures, investigation results, reference facts, and troubleshooting.

## Find and read

Run commands from the Library root:

```sh
npm run --silent library -- find <text>
```

Find searches all shelves by default. Each result names its shelf and uses a qualified ID such as `work/node-setup`. Narrow results with `--type`, `--system`, `--repo`, `--external`, `--tag`, `--status`, or `--shelf <name>`. Use `--all` to include archived entries. Add `--json` when another tool must read the result; JSON keeps `id` bare and adds `shelf`.

Read one result with `show <id>`. Use `<shelf>/<id>` if the bare ID is not unique. Read only one section with:

```sh
npm run --silent library -- show <id> --section <section-name>
```

Use the exact section name from the entry. Read the full entry only when its other sections are needed.

## Draft an entry

1. Confirm the target shelf with the owner before drafting. Use the default shelf unless the owner names another shelf. Read the shelf path from `local/shelves.toml`; do not show the path in command output. If no default shelf is registered, ask the owner to choose or create one.
2. Search for the topic and related entries first. Check all shelves so that the new entry will not repeat existing knowledge.
3. Choose the matching file in `templates/`: `concept.md`, `how-to.md`, `spike.md`, `reference.md`, or `troubleshooting.md`.
4. Create `<shelf-path>/entries/<id>.md` with a lowercase kebab-case ID. Keep the required section names and order from the template. Set `status: draft`. Add only the fields that apply. Use tags from that shelf's `tags.toml`. When the entry refers to systems, repositories, or externals, add their IDs in lowercase kebab-case.
5. Run `npm run --silent library -- check --shelf <name>`. Fix all errors. Warnings alone do not fail the check.
6. Leave each new entry as a draft in the review queue. Offer the owner a review of the session's drafts. When the owner asks to review drafts, list them with `npm run --silent library -- list --status draft` and ask about each one. Leave each unapproved entry as a draft.

Only the owner can approve an entry. Change `status` to `approved` and set `reviewed` to the current date only after the owner clearly approves that entry. Then run the check again and commit the approved change on its shelf with `git -C <shelf-path>`. If the shelf is missing or is not a Git repository, ask the owner before using `npm run --silent library -- init <name>`. That command creates only missing parts and never overwrites a file.

## Change an existing entry

Find and read the entry before you edit it. Use `<shelf>/<id>` when a bare ID is ambiguous. Read its shelf path from `local/shelves.toml`. Keep edits within the requested scope.

A small fix keeps the meaning. Examples include spelling, wording that does not change meaning, formatting, and a broken link. A small fix does not need approval.

A change in meaning needs the owner's approval. Set the entry back to `status: draft`, run `library check --shelf <name>`, and leave it in the review queue. Leave it as a draft until the owner approves it.

## Archive an entry

Ask the owner to confirm before archiving. After confirmation, set `status: archived`. Add `replaced-by: <id>` only when a newer entry replaces it. Find and check the replacement first. Run the check on the entry's shelf after the change. Never archive an entry without the owner's confirmation.
