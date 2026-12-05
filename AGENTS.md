# AGENTS.md

This repository is the Library, the Nautilus module that stores short knowledge entries on the owner's shelves and finds them again. Rules are in [CONSTITUTION.md](CONSTITUTION.md); conventions are in [CONTRIBUTING.md](CONTRIBUTING.md); terms are in [GLOSSARY.md](GLOSSARY.md); the entry format, layout, and commands are in [docs/structure.md](docs/structure.md); a first shelf and entry are in [docs/getting-started.md](docs/getting-started.md).

## Tools

The Nautilus modules are commands on `PATH`. Run `<tool> describe --json` for every command, option, output field, and error code, and pass `--json` when a command supports it.

| Tool | Holds | Scopes |
| --- | --- | --- |
| `library` | This repository's CLI: knowledge entries and topic tags, with `find`, `show`, `list`, `check`, the `shelf` commands (`list`, `create`, `clone`, `sync`, `remote`), the write commands, `describe`, and `--version` | Shelves: `library shelf list`. `find` and `list` read all shelves; pass `--shelf <name>` to narrow a command to one. Every write names its shelf |
| `gh`, `glab` | Merge requests on GitHub and GitLab | – |

Only the owner approves entries, and entries live only on shelves, never in this repository ([rules I and II](CONSTITUTION.md#rules)). Use the `library` skill to find, draft, and change entries.
