---
status: accepted
---

# Contacts live in the Library, not in Charts

The Library keeps people as `contact` entries on a shelf, and other entries name them in their `contacts` field. Knowing who to ask about what is knowledge, so it belongs with the other entries. Entries already refer to Charts' systems and repositories by ID without reading Charts ([rule III](../../CONSTITUTION.md#iii-the-library-knows-no-other-module)), so the Library could check only the form of an ID for a person kept in Charts, never who that person is or what to ask them. Charts' `owner` field stays free text.

## Considered options

- **A person catalog in Charts that entries refer to by ID.** Rejected because it puts knowledge about people into the catalog of systems and repositories, and it changes Charts' free-text `owner` field for a need that only the Library has.

## Consequences

- Contact details are personal data, so they stay on the owner's local shelves.
- An entry names contacts only on its own shelf, and `check` reports a `contacts` ID that names no `contact` entry there.
- `retype` refuses to change a `contact` that other entries on its shelf name in `contacts`.
- Charts' `owner` field stays free text.
