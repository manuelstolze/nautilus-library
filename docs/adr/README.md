# Architecture decision records

This folder holds the Library's architecture decision records (ADRs). An ADR records that a decision was made and why. [CONSTITUTION.md](../../CONSTITUTION.md) holds the mandatory rules; a rule that comes from an ADR names it.

## When to write one

Write an ADR only when a decision is hard to reverse, would surprise a reader without context, and was a real trade-off between alternatives. Skip it when any of the three is missing.

## Format and numbering

Follow [the ADR format](../../.agents/skills/engineering/domain-modeling/ADR-FORMAT.md). Name the file `NNNN-<slug>.md`, with the next free four-digit number.

## Changing a decision

Do not rewrite an accepted ADR. Record a changed decision in a new ADR that names the one it replaces. In the same change, set the old ADR's `status:` to `superseded by ADR NNNN`, or to `partly superseded by ADR NNNN` when the new ADR replaces only part of it, and update its status in [Records](#records). The status is metadata, so it may change in an accepted ADR. Fixing typos and broken links is allowed.

When a changed decision affects a constitution rule, change the rule through the `update-constitution` skill and update its ADR reference in the same change.

## Records

Each ADR with its status, as its frontmatter holds it:

- [ADR 0001: The Library uses lean hexagonal architecture](0001-hexagonal-architecture.md) (accepted)
- [ADR 0002: Knowledge lives on independent shelves](0002-knowledge-lives-on-independent-shelves.md) (partly superseded by ADR 0006)
- [ADR 0003: Contacts live in the Library, not in Charts](0003-contacts-live-in-the-library.md) (accepted)
- [ADR 0004: Module documentation is self-contained](0004-module-documentation-is-self-contained.md) (accepted)
- [ADR 0005: The Library knows no other module and is reached only through its command](0005-the-library-knows-no-other-module.md) (accepted)
- [ADR 0006: Shelves register in a config file, with remotes and sync](0006-shelves-register-in-a-config-file-with-remotes.md) (accepted)
- [ADR 0007: Lint with type-aware Oxlint](0007-lint-with-type-aware-oxlint.md) (accepted)
