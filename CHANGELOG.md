# Changelog

Changes to the Library's contract: its commands, options, `--json` fields, and error codes. [CONTRIBUTING.md](CONTRIBUTING.md#versions) sets the version rules.

## 1.2.0

- `library init <name> <path>` requires the shelf path. Without it, `init` fails with error code `usage`.
- A relative `<path>` resolves against the current directory. The shelf registry stores the absolute path.
- A shelf never lies inside the Library root. `init` refuses a path that is the Library root or lies inside it, `local/` included, after resolving `..` and symbolic links, with error code `refused`. Nothing is created or registered.
- `library shelves --json` adds `inside_library_root` to each shelf: whether its registered path is the Library root or lies inside it. The text output prints one warning line for each such shelf. The shelf stays usable.
- `library check` no longer warns about a `data/` folder in the Library root.
