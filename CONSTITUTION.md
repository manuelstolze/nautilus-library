<!--
Sync Impact Report

2.0.0 (2026-11-17)
- Version: 1.2.0 → 2.0.0
- Changed rules: Rule I. Drafts wait in the review queue instead of being approved before the session ends.
- Affected guidance: `docs/structure.md`, `.agents/skills/library/SKILL.md`, and new `GLOSSARY.md`.
- Open follow-up: `docs/overview.md` in nautilus-bridge still says the owner approves knowledge before the session ends (`NBR-0021`).

1.2.0 (2026-11-13)
- Version: 1.1.0 → 1.2.0
- Changed rules: new rule VI from ADR 0001. The core does no I/O.
- Affected guidance: docs/structure.md and CONTRIBUTING.md.
- Open follow-up: apply rule VI in nautilus-logbook and nautilus-bridge.

1.1.0 (2026-11-12)
- Version: 1.0.0 → 1.1.0
- Changed rules: new rule V. Other modules reach the Library's data only through its
  commands, with no store paths in its output (nautilus-bridge ADR 0006).
- Affected guidance: none.
- Open follow-up: check the JSON output for paths into the store and remove them.

1.0.0 (2026-11-12)
- Version: unversioned → 1.0.0
- Changed rules: added rules I to IV. They move existing rules here from README.md and
  CONTRIBUTING.md without changing their meaning.
- Affected guidance: README.md, CONTRIBUTING.md.
- Open follow-up: none.
-->

# nautilus-library Constitution

Version 2.0.0

These are the mandatory rules for the Library. They bind every change to this repository and every agent that runs its skills. Other guidance in this repository links to these rules instead of repeating them. Conventions, such as branch names, commit messages, and checks, are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Rules

### I. Only the owner approves

Agents write drafts, but never approve them. A draft waits in the review queue until the owner approves, changes, or archives it. An agent may offer the owner a review of its drafts, but does not have to ask before the session ends.

Small fixes to approved entries do not need a new approval: typos, wording that keeps the meaning, formatting, and broken links. The commit message in `data/` names the fix. A change in meaning sets the entry back to `draft`. Entries are archived, never deleted.

### II. Entries live only in `data/`

Entries and topic tags live in `data/`, its own local Git repository without a remote, which the Library ignores. They are committed there, never in the Library.

### III. The Library knows no other module

The Library keeps only its own data. It calls no other module and reads no other module's files. It refers to systems, repositories, and externals by ID and checks only the form of those IDs (nautilus-bridge ADR 0002).

### IV. The Library stays within its responsibilities

The Library is responsible for:

- Storing, finding, and updating knowledge entries.
- Recording each entry's approval and review date.
- Linking entries to the systems, repositories, and externals they concern.

The Library is not responsible for:

- Running investigations. That belongs in `nautilus-sonar`; the Library stores the results.
- The list of systems and repositories. That belongs in `nautilus-charts`.
- Architecture decisions. They live in each repository's own `docs/adr/`.

Work that belongs to another module goes to that module.

### V. The Library is reached only through its commands

Other modules reach the Library's data only through its commands, with text in and out: arguments, standard input, and `--json`. Its output carries content, never a path into its own store. Paths to the change owner's repositories are data, not store paths (nautilus-bridge ADR 0006).

### VI. The core does no I/O

The Library uses lean hexagonal architecture (ADR 0001). The core, in `src/domain/` and `src/commands/`, imports only other core files and does not use `console` or `process`. Files and Git are reached only through ports that the core defines, implemented by adapters in `src/adapters/`. The CLI adapter renders the data that use cases return; the core never writes output. Add a port only at a real boundary. `scripts/library.ts` wires the adapters to the commands. A test enforces this rule.

## Governance

- This file is the only source of the Library's mandatory rules. Other documents and skills link to a rule instead of copying it.
- A rule that comes from an architecture decision names its ADR. The ADR keeps the reasons and the rejected options.
- Change these rules only through the `update-constitution` skill and with the repository owner's explicit approval. That skill sets the version and adds a Sync Impact Report at the top of this file.
