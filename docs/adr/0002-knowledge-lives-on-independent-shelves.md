# Knowledge lives on independent shelves

The Library keeps entries and topic tags on independent shelves, each in its own local Git repository and registered by name in `local/shelves.toml`. This keeps areas such as work and private knowledge apart without a fixed limit, while links remain within one shelf.

## Considered options

- **One `data/` folder with a work or private tag.** Rejected because tags do not keep entries and their histories apart.
- **Sub-folders inside `data/`.** Rejected because all entries would still share one Git repository and history.
- **One Library checkout per area.** Rejected because it duplicates the tool and makes search across areas harder.
