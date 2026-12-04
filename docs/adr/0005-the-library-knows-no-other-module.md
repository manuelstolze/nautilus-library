---
status: accepted
---

# The Library knows no other module and is reached only through its command

The Library is a record module: it keeps only its own data and knows no other module. Only workflow modules, such as the Bridge, call other modules, and they resolve and check IDs when they write them. Before this split, record modules read Charts' folders to check IDs, which tied them to Charts' layout, repeated the same lookup, and gave different results depending on whether Charts was on the machine. So the Library's `check` validates the form of an ID that names another module's item, never whether that item exists.

Other modules reach the Library's data only through the `library` command, with text in and out: arguments, standard input, and `--json`. No path into a shelf crosses between modules, and the Library's output carries content, never a path into its store. Modules may later run in their own containers, where no filesystem is shared. The rule binds the workflow, not development: when the Library is the target of a change, an agent reads its source like that of any other repository.

The command is versioned and on `PATH`. `library` runs with plain Node, checks the Node version before it loads, and reports its semantic version, which is the version of its contract: a removed or changed command, option, `--json` field, or error code is a major change, and an addition is minor. With `--json`, a failure prints one error object whose code sets the exit code, and callers branch on the code, never on the message. `library describe --json` lists the commands, options, output fields, and error codes. Short direct commands cost agents fewer tokens and permission prompts than npm scripts.

## Considered options

- **Keep optional Charts checks in the Library.** Rejected: they depended on Charts' folder layout and gave results that depended on what was installed.
- **Let other modules read shelves at a path.** Rejected: it needs a shared filesystem, and the Library would no longer be the only one that writes its format.
- **Run the Library through npm scripts.** Rejected: the long form costs agents tokens and permission prompts, and npm adds output that is not part of the contract.

## Consequences

- An entry edited by hand can name an ID that no other module lists. Nothing reports it, and a misspelled ID only makes a search miss that entry.
