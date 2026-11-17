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

Find an entry before reading it. Narrow results with `--type`, `--system`, `--repo`, `--external`, `--tag`, or `--status`. Use `--all` to include archived entries. Add `--json` when another tool must read the result.

Read one result with `show <id>`. Read only one section with:

```sh
npm run --silent library -- show <id> --section <section-name>
```

Use the exact section name from the entry. Read the full entry only when its other sections are needed.

## Draft an entry

1. Search for the topic and related entries first. Check that the new entry will not repeat existing knowledge.
2. Choose the matching file in `templates/`: `concept.md`, `how-to.md`, `spike.md`, `reference.md`, or `troubleshooting.md`.
3. Create `data/entries/<id>.md` with a lowercase kebab-case ID. Keep the required section names and order from the template. Set `status: draft`. Add only the fields that apply. Use tags from `data/tags.toml`. When the entry refers to systems, repositories, or externals, add their IDs in lowercase kebab-case.
4. Run `npm run --silent library -- check`. Fix all errors. Warnings alone do not fail the check.
5. Leave each new entry as a draft in the review queue. Offer the owner a review of the session's drafts. When the owner asks to review drafts, list them with `npm run --silent library -- list --status draft` and ask about each one. Leave each unapproved entry as a draft.

Only the owner can approve an entry. Change `status` to `approved` and set `reviewed` to the current date only after the owner clearly approves that entry. Then run the check again and commit the approved change in the `data/` repository with `git -C data`. If the check warns that `data/` is missing or is not a Git repository, ask the owner before running `npm run --silent library -- init`. It creates only what is missing and never overwrites.

## Change an existing entry

Find and read the entry before you edit it. Keep edits within the requested scope.

A small fix keeps the meaning. Examples include spelling, wording that does not change meaning, formatting, and a broken link. A small fix does not need approval.

A change in meaning needs the owner's approval. Set the entry back to `status: draft`, run the check, and leave it in the review queue. Leave it as a draft until the owner approves it.

## Archive an entry

Ask the owner to confirm before archiving. After confirmation, set `status: archived`. Add `replaced-by: <id>` only when a newer entry replaces it. Find and check the replacement first. Run the check after the change. Never archive an entry without the owner's confirmation.
