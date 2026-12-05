# Constitution history

This file holds the earlier Sync Impact Reports of [CONSTITUTION.md](../CONSTITUTION.md), newest first. The constitution keeps only its newest report. The `update-constitution` skill moves the previous report here when it adds a new one.

Each open follow-up ends with `(open)`, or with `(closed: <change or document>)` naming what closed it. A report with no follow-up has no marker. A later change that resolves an open follow-up marks it closed.

```text
3.3.0 (2026-12-04)
- Version: 3.2.0 → 3.3.0
- Changed rules: VIII added. The Library's documentation never mentions
  another Nautilus module's documentation and restates what it needs
  (ADR 0004). Rule VII: the Library owns its copy of docs/conventions.md;
  a change to it may start in any module and follows in every other
  module's copy (ADR 0004). Rules III and V cite the Library's ADR 0005
  instead of other modules' ADRs; their content stays. Module-owner
  approval came through the change owner's approval of the NLI-0016
  specification.
- Affected guidance: docs/constitution-history.md, docs/adr/README.md,
  docs/conventions.md, CONTRIBUTING.md, and GLOSSARY.md.
- Open follow-up: none.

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

3.1.0 (2026-12-02)
- Version: 3.0.0 → 3.1.0
- Changed rules: Rule IV. The Library is also responsible for providing project-document templates. Governance wording: the module owner approves rule changes.
- Affected guidance: `README.md`, `docs/structure.md`, `GLOSSARY.md`.
- Open follow-up: none.

3.0.0 (2026-11-17)
- Version: 2.0.0 → 3.0.0
- Changed rules: Rule II. Entries and topic tags now live only on independent shelves.
- Affected guidance: `README.md`, `CONTRIBUTING.md`, `docs/structure.md`, `GLOSSARY.md`, and the `library` skill.
- Open follow-up: `NBR-0021`. (closed: NBR-0021)

2.0.0 (2026-11-17)
- Version: 1.2.0 → 2.0.0
- Changed rules: Rule I. Drafts remain in a review queue until the owner reviews them.
- Affected guidance: `docs/structure.md`, `.agents/skills/library/SKILL.md`, and new `GLOSSARY.md`.
- Open follow-up: `docs/overview.md` in nautilus-bridge still tells agents to obtain owner approval before ending their session (`NBR-0021`). (closed: NBR-0021)

1.2.0 (2026-11-13)
- Version: 1.1.0 → 1.2.0
- Changed rules: new rule VI from ADR 0001. The core does no I/O.
- Affected guidance: docs/structure.md and CONTRIBUTING.md.
- Open follow-up: apply rule VI in nautilus-logbook and nautilus-bridge. (closed: nautilus-logbook ADR 0001, nautilus-bridge ADR 0014)

1.1.0 (2026-11-12)
- Version: 1.0.0 → 1.1.0
- Changed rules: new rule V. Other modules reach the Library's data only through its
  commands, with no store paths in its output (nautilus-bridge ADR 0006).
- Affected guidance: none.
- Open follow-up: check the JSON output for paths into the store and remove them. (closed: NLI-0005)

1.0.0 (2026-11-12)
- Version: unversioned → 1.0.0
- Changed rules: added rules I to IV. They move existing rules here from README.md and
  CONTRIBUTING.md without changing their meaning.
- Affected guidance: README.md, CONTRIBUTING.md.
- Open follow-up: none.
```
