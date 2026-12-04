<!--
Sync Impact Report

3.2.0 (2026-12-04)
- Version: 3.1.0 → 3.2.0
- Changed rules: VII added. Every change follows docs/conventions.md, the
  shared skill layout and command-line contract, and a change that
  departs from it changes that document first, in the Bridge
  (nautilus-bridge ADR 0039). The preamble keeps CONTRIBUTING.md for the
  other conventions, such as branch names, commit messages, and checks,
  and points to rule VII for the shared conventions. No other rule
  changes. Module-owner approval came through the change owner's approval
  of the NLI-0015 specification.
- Affected guidance: docs/constitution-history.md, docs/conventions.md,
  CONTRIBUTING.md, and docs/structure.md.
- Open follow-up: none.
-->

# nautilus-library Constitution

Version 3.2.0

These are the mandatory rules for the Library. They bind every change to this repository and every agent that runs its skills. Other guidance in this repository links to these rules instead of repeating them. Other conventions, such as branch names, commit messages, and checks, are in [CONTRIBUTING.md](CONTRIBUTING.md). The shared skill layout and command-line contract are in the shared conventions that [rule VII](#vii-every-change-follows-the-shared-conventions) binds every change to.

## Rules

### I. Only the owner approves

Agents write drafts, but never approve them. A draft waits in the review queue until the owner approves, changes, or archives it. An agent may offer the owner a review of its drafts, but does not have to ask before the session ends.

Small fixes to approved entries do not need a new approval: typos, wording that keeps the meaning, formatting, and broken links. The commit message on the entry's shelf names the fix. A change in meaning sets the entry back to `draft`. Entries are archived, never deleted.

### II. Entries live only on shelves

Entries and topic tags live only on shelves. A shelf is its own local Git repository, outside the Library's tracked files, registered in the ignored `local/shelves.toml`. Entries are committed on their shelf, never in the Library. Shelves are independent: an entry links only to entries on its own shelf ([ADR 0002](docs/adr/0002-knowledge-lives-on-independent-shelves.md)).

### III. The Library knows no other module

The Library keeps only its own data. It calls no other module and reads no other module's files. It refers to systems, repositories, and externals by ID and checks only the form of those IDs (nautilus-bridge ADR 0002).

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

Other modules reach the Library's data only through its commands, with text in and out: arguments, standard input, and `--json`. Its output carries content, never a path into its own store. Paths to the change owner's repositories are data, not store paths (nautilus-bridge ADR 0006).

### VI. The core does no I/O

The Library uses lean hexagonal architecture (ADR 0001). The core, in `src/domain/` and `src/commands/`, imports only other core files and does not use `console` or `process`. Files and Git are reached only through ports that the core defines, implemented by adapters in `src/adapters/`. The CLI adapter renders the data that use cases return; the core never writes output. Add a port only at a real boundary. `scripts/library.ts` wires the adapters to the commands. A test enforces this rule.

### VII. Every change follows the shared conventions

Every change to this repository follows the [shared Nautilus conventions](docs/conventions.md): the skill layout and the command-line contract. A change that departs from them changes `docs/conventions.md` first, in the Bridge, and the other modules copy it unchanged in their own changes (nautilus-bridge ADR 0039). The conventions' content stays in that document; this rule holds only the obligation.

## Governance

- This file is the only source of the Library's mandatory rules. Other documents and skills link to a rule instead of copying it.
- A rule that comes from an architecture decision names its ADR. The ADR keeps the reasons and the rejected options.
- Change these rules only through the `update-constitution` skill and with the module owner's explicit approval. That skill sets the version and adds a Sync Impact Report at the top of this file.
