<!--
Sync Impact Report

4.0.0 (2026-12-05)
- Version: 3.3.0 → 4.0.0
- Changed rules: Rule II. The shelf registry is the per-machine
  shelves.json in the Library's config folder instead of the ignored
  local/shelves.toml, and every shelf records a remote (ADR 0006).
  Rule V. A shelf path may appear only in the text output of
  `shelf list`, never in --json (ADR 0006). Module-owner approval came
  through the change owner's approval of the NLI-0019 specification.
- Affected guidance: docs/constitution-history.md, docs/adr/README.md,
  ADR 0002 (partly superseded), README.md, docs/structure.md,
  docs/getting-started.md, CONTRIBUTING.md, AGENTS.md, GLOSSARY.md, and
  the library skill.
- Open follow-up: the Bridge still calls `library shelves` and relies on
  the default shelf; a later Bridge change adapts it. (open)
-->

# nautilus-library Constitution

Version 4.0.0

These are the mandatory rules for the Library. They bind every change to this repository and every agent that runs its skills. Other guidance in this repository links to these rules instead of repeating them. Other conventions, such as branch names, commit messages, and checks, are in [CONTRIBUTING.md](CONTRIBUTING.md). The shared skill layout and command-line contract are in the shared conventions that [rule VII](#vii-every-change-follows-the-shared-conventions) binds every change to.

## Rules

### I. Only the owner approves

Agents write drafts, but never approve them. A draft waits in the review queue until the owner approves, changes, or archives it. An agent may offer the owner a review of its drafts, but does not have to ask before the session ends.

Small fixes to approved entries do not need a new approval: typos, wording that keeps the meaning, formatting, and broken links. The commit message on the entry's shelf names the fix. A change in meaning sets the entry back to `draft`. Entries are archived, never deleted.

### II. Entries live only on shelves

Entries and topic tags live only on shelves. A shelf is its own Git repository, outside the Library's tracked files, with a remote the Library keeps in sync. Shelves are registered in the per-machine shelf registry, `shelves.json` in the Library's config folder, which is never committed. Entries are committed on their shelf, never in the Library. Shelves are independent: an entry links only to entries on its own shelf ([ADR 0002](docs/adr/0002-knowledge-lives-on-independent-shelves.md), [ADR 0006](docs/adr/0006-shelves-register-in-a-config-file-with-remotes.md)).

### III. The Library knows no other module

The Library keeps only its own data. It calls no other module and reads no other module's files. It refers to systems, repositories, and externals by ID and checks only the form of those IDs ([ADR 0005](docs/adr/0005-the-library-knows-no-other-module.md)).

### IV. The Library stays within its responsibilities

The Library is responsible for:

- Storing, finding, and updating knowledge entries.
- Recording each entry's approval and review date.
- Linking entries to the systems, repositories, and externals they concern.
- Providing templates for project documents: a constitution and a contribution guide, in `templates/`.

The Library is not responsible for:

- Running investigations. That belongs in `nautilus-sonar`; the Library stores the results.
- The list of systems and repositories. That belongs in `nautilus-charts`.
- Architecture decisions. They live in each repository's own `docs/adr/`.

Work that belongs to another module goes to that module.

### V. The Library is reached only through its commands

Other modules reach the Library's data only through its commands, with text in and out: arguments, standard input, and `--json`. Its output carries content, never a path into its own store, with one exception: the text output of `shelf list` shows each shelf's path to the owner, and its `--json` output never does. Paths to the change owner's repositories are data, not store paths ([ADR 0005](docs/adr/0005-the-library-knows-no-other-module.md), [ADR 0006](docs/adr/0006-shelves-register-in-a-config-file-with-remotes.md)).

### VI. The core does no I/O

The Library uses lean hexagonal architecture (ADR 0001). The core, in `src/domain/` and `src/commands/`, imports only other core files and does not use `console` or `process`. Files and Git are reached only through ports that the core defines, implemented by adapters in `src/adapters/`. The CLI adapter renders the data that use cases return; the core never writes output. Add a port only at a real boundary. `scripts/library.ts` wires the adapters to the commands. A test enforces this rule.

### VII. Every change follows the shared conventions

Every change to this repository follows the [shared Nautilus conventions](docs/conventions.md): the skill layout and the command-line contract. A change that departs from them changes `docs/conventions.md` first. The Library owns its copy of that document: a change to it may start in any module, and the same change follows in every other module's copy, in that module's own change ([ADR 0004](docs/adr/0004-module-documentation-is-self-contained.md)). The conventions' content stays in that document; this rule holds only the obligation.

### VIII. The documentation is self-contained

The Library's documentation never mentions another Nautilus module's documentation: no link to it, no file path into another module, source and state paths included, no plain-text citation of another module's ADR by its number, and no pointer to another module's README, glossary, skills, or other documents. The Library restates in its own words what it needs. It may name another module, its commands, and its skills, and may link to a repository's root. Existing ADRs and constitution history entries stay as written, and Logbook change documents are not covered ([ADR 0004](docs/adr/0004-module-documentation-is-self-contained.md)).

## Governance

- This file is the only source of the Library's mandatory rules. Other documents and skills link to a rule instead of copying it.
- A rule that comes from an architecture decision names its ADR. The ADR keeps the reasons and the rejected options.
- Change these rules only through the `update-constitution` skill and with the module owner's explicit approval. That skill sets the version and adds a Sync Impact Report at the top of this file.
