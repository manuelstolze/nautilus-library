---
status: partly superseded by ADR 0006
---

# Knowledge lives on independent shelves

The Library keeps entries and topic tags on independent shelves, each in its own local Git repository and registered by name in `local/shelves.toml`. This keeps areas such as work and private knowledge apart without a fixed limit, while links remain within one shelf.

## Considered options

- **One `data` folder with a work or private tag.** Rejected because tags do not keep entries and their histories apart.
- **Sub-folders inside `data`.** Rejected because all entries would still share one Git repository and history.
- **One Library checkout per area.** Rejected because it duplicates the tool and makes search across areas harder.

## Consequences

- An entry links only to entries on its own shelf; a link to another shelf is an error.
- Each shelf has its own tags in its `tags.toml`, and tags on one shelf do not apply to another.
- Each shelf is its own Git repository without a remote unless the owner adds one, so the owner backs it up.
- Commands never print a shelf path. A bare ID works only when it is unique across shelves; otherwise use `<shelf>/<id>`.
- The Library no longer reads the old `data/` folder, and `check` warns while it exists.
