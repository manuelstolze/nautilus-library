# Contributing to nautilus-library

nautilus-library is the knowledge catalog of Nautilus. Read [the README](./README.md), [the constitution](./CONSTITUTION.md), [the shared conventions](./docs/conventions.md), and [the structure](./docs/structure.md) before contributing. The constitution's rules are mandatory; this guide holds the Library's own conventions. New to the Library? Start with [the getting-started guide](./docs/getting-started.md).

## Scope and change discipline

- Keep changes small, focused, and easy to review.
- Read the relevant instructions, skills, templates, and documents before changing them.
- Update documentation when a change affects how the module is used.
- Check changes with commands or examples suited to the files changed.
- Do not commit credentials, secrets, personal settings, or machine-specific paths.

## Shared conventions

The skill layout and the command-line contract follow [the shared conventions](./docs/conventions.md), as [rule VII](./CONSTITUTION.md#vii-every-change-follows-the-shared-conventions) of the constitution requires. The Library owns its copy of `docs/conventions.md`: a change to it may start in any module, and the same change follows in every other module's copy, in that module's own change ([ADR 0004](./docs/adr/0004-module-documentation-is-self-contained.md)). All other rules are in this guide, aligned with the branch, commit, version, tooling, repository-file, and check rules of the other Nautilus modules.

## Tooling

The Library uses the shared Nautilus toolchain:

| Tool | Version |
| --- | --- |
| Node | `>=26` |
| `typescript` | `^7.0.2` |
| `@types/node` | `^26.6.6` |

Every Nautilus module with a `package.json` declares these versions. A toolchain change may start in any module, and the same change follows in every other module.

All tooling is TypeScript that Node runs directly by stripping its types: `tsconfig.json` sets `erasableSyntaxOnly`, so the type check, `tsc --noEmit`, rejects, for example, enums and parameter properties. Tests use `node:test`. Add a runtime dependency only when the standard library is not enough, and commit `package-lock.json` with it. `bin/library.js` is the `library` command; it checks Node before it loads the Library, and the [README](./README.md#development-setup) shows how to run it from a checkout.

Beyond `strict`, `tsconfig.json` sets `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `noImplicitOverride`, and `exactOptionalPropertyTypes`. An optional property that may hold `undefined` says so in its type, as `name?: string | undefined`.

Oxlint lints the code type-aware, as `oxlint --type-aware .` with `oxlint-tsgolint`, configured in `.oxlintrc.json`: `no-floating-promises`, `no-misused-promises`, and `switch-exhaustiveness-check` are errors, with the `node:test` functions known to be safe to call without `await`, beside the rules of ESLint's recommended set that Oxlint offers. `max-lines` warns about a file in `src` or `scripts` over 500 lines without failing the check ([ADR 0007](./docs/adr/0007-lint-with-type-aware-oxlint.md)).

Prettier formats the code and JSON files (`.ts`, `.js`, `.mjs`, `.json`) with a print width of 120 and its other defaults, set in `.prettierrc.json`; `.prettierignore` leaves out `package-lock.json` and `node_modules/`. Markdown and YAML are not formatted. Run `npm run format` to rewrite the files; `npm run check` fails on an unformatted file. `.git-blame-ignore-revs` lists the format-only commits; run `git config blame.ignoreRevsFile .git-blame-ignore-revs` once so that `git blame` skips them.

A catch around a file-system call handles only the error codes it expects, such as a missing file through `isMissingFile` from `src/adapters/files.ts`, and rethrows any other. Split a try that reads a file and parses it, so the read rethrows and only the parse may fail. A catch around parsing alone may stay bare; every other catch that handles errors broadly, such as one that reports any write failure as the command's error, carries a one-line comment saying why.

Keep production code under `src/`, the entry point in `scripts/`, and tests under `tests/`.

Only the boundary files start processes: in `src`, only `src/adapters/git-cli.ts` imports `node:child_process`, as [`testing-boundaries`](./.agents/skills/engineering/testing-boundaries/SKILL.md) sets out. `tests/architecture.test.ts` fails when another `src` file does. A new boundary file changes this list and the test's list in the same change.

## Repository files

Every Nautilus module has these files at its root.

| File | Holds |
| --- | --- |
| `README.md` | Getting started with the module and its own setup |
| `CONTRIBUTING.md` | The module's contributing rules, with the same sections for tooling (`Tooling`) and the documentation map (`Documentation`) |
| `AGENTS.md` | The entry point for any agent working in the repository |
| `CLAUDE.md` | A symbolic link to `AGENTS.md` |
| `CONSTITUTION.md` | The module's mandatory rules, including the rule that binds every change to `docs/conventions.md` |
| `GLOSSARY.md` | The module's terms |
| `docs/conventions.md` | The [shared conventions](./docs/conventions.md), the same text in every module, each owning its copy |
| `LICENSE` | The MIT license |
| `SECURITY.md` | The security policy, the same in every module |
| `CODE_OF_CONDUCT.md` | The code of conduct, the same in every module |

## Versions

The Library has a semantic version in `package.json`, which `library --version` and `library describe --json` report. The version is the version of the Library's contract: its commands, options, `--json` fields, and error codes ([docs/structure.md](./docs/structure.md#errors-and-exit-codes)).

Until the public release, the major version is 0:

- **Minor:** a command, option, output field, or error code is removed or changes its meaning.
- **Patch:** a command, option, output field, or error code is added, or a change callers cannot see, such as a fix or a documentation change.

1.0.0 marks the public release. From then on, these rules apply:

- **Major:** a command, option, output field, or error code is removed or changes its meaning.
- **Minor:** a command, option, output field, or error code is added.
- **Patch:** a change callers cannot see, such as a fix or a documentation change.

Set the version in the merge request. The bump is its own commit, which changes only `package.json` and `package-lock.json`:

1. Edit `version` in `package.json`.
2. Run `npm install --package-lock-only` so that `package-lock.json` carries the same version.
3. Commit with `🔧 chore(<scope>): bump version to <x.y.z>`, with the scope from [Commit messages](#commit-messages).

After the merge, the [`tag-version` workflow](./.github/workflows/tag-version.yml) tags `v<version>` on `main`, only after `npm run check` passes on the pushed commit; do not tag by hand. A version left untagged by a failed check is tagged by the next green push to `main` if `package.json` still has that version, on that push's commit.

Each new tag starts the separate `notify-tap` job, which sends a `module-released` notice to `homebrew-nautilus`. The job needs the repository secret `NAUTILUS_TAP_TOKEN`. A skipped tag sends no notice. If the notice fails, the tag stays; run `scripts/bump` in the tap to update its formula manually.

## Branches and merge requests

Use a branch for changes that will be shared for review, in this format. The scope is the ticket, not the repository key, because repositories can share a ticket project key and checks often require a tracker ticket:

```text
<type>/<scope>_<short-description>
```

The type is one from the [type table](#commit-messages). The short description is lowercase and hyphen-separated.

For a recorded change, the scope is required. Choose it in this order:

1. The ticket ID, when one is set.
2. Otherwise, `<ticket-key>-0`, when Charts provides a ticket key.
3. Otherwise, the Logbook change ID.

For an unrecorded change or work outside a change, use the ticket named by the change owner, else `<ticket-key>-0` when Charts provides a ticket key, else `<repository-key>-0` when Charts provides a repository key. If none exists, use `<type>/<short-description>` without a scope.

```text
feat/D6Y-1234_add-section-filter
fix/D6Y-0_check-entry-links
docs/NLI-0015_follow-shared-conventions
```

When using a shared remote, open a merge request (a GitHub pull request) before merging. Keep it focused, explain why the change is needed, and list the checks you ran and any known limitations.

## Commit messages

Use this commit header:

```text
<emoji> <type>(<scope>): <imperative subject>
```

Any emoji is allowed, but use exactly one, and the type must be one from this table. The emoji in the table is the usual choice for its type.

| Emoji | Type | Use for |
| --- | --- | --- |
| ✨ | `feat` | A new feature |
| 🐛 | `fix` | A bug fix |
| ✏️ | `fix` | A typo or wording fix in content |
| 📝 | `docs` | Documentation-only changes |
| 💄 | `style` | Formatting changes without logic changes |
| ♻️ | `refactor` | Code restructuring without a feature or fix |
| ⚡️ | `perf` | Performance improvements |
| ✅ | `test` | Adding or updating tests |
| 🏗️ | `build` | Build-system or dependency changes |
| 👷 | `ci` | Automated check or release workflow changes |
| 🔧 | `chore` | Maintenance and tooling changes |
| ⏪️ | `revert` | Reverting an earlier change |
| 🔒️ | `security` | Security fixes |
| 🚀 | `deploy` | Deployment-related changes |

The scope is the branch scope. For a recorded change, it is the change's scope from [Branches and merge requests](#branches-and-merge-requests); when that scope differs from the change ID, keep the change ID in a `Change:` trailer. Outside a recorded change, follow the branch order: the ticket, then `<ticket-key>-0`, then `<repository-key>-0`. Never use the module name, such as `library`, as the scope. If none exists, leave the scope out: `<emoji> <type>: <subject>`.

```text
✨ feat(D6Y-1234): add stale filter
📝 docs(NLI-0015): copy the shared Nautilus conventions
```

Keep each commit focused. Keep the header at 72 characters or fewer, including the emoji and scope, and body lines at 72 characters or fewer. Use a command in the subject, such as `add` or `fix`, and do not end it with a period. Explain why in the body when the subject does not make it clear. A commit made without delegation needs no `Task:` trailer; a delegated commit follows the delegation prompt.

These rules cover commits in this repository. Commits that the `library` write commands make on a shelf follow [docs/structure.md](./docs/structure.md#git). A version bump is its own commit, `🔧 chore(<scope>): bump version to <x.y.z>`, as [Versions](#versions) sets out.

## Entries

Read [docs/structure.md](./docs/structure.md) for entry types, sections, fields, and statuses. Follow the [library skill](./.agents/skills/library/SKILL.md) when finding, writing, or archiving entries.

Entries and topic tags live only on shelves, as [rule II of the constitution](./CONSTITUTION.md#ii-entries-live-only-on-shelves) sets out. Create a shelf with a name, a path, and a private remote:

```bash
library shelf create <name> --path <path> --remote <url>
```

A relative path resolves against the current directory. A shelf never lies inside the Library root; `shelf create` refuses such a path. For example, `library shelf create example --path ~/library/example --remote <url>` keeps a shelf in `~/library/`, one layout among many. Keep the remote private, because a shelf can hold contacts. `library shelf clone` sets up an existing shelf from its remote on another machine, and `library shelf remote <name> <url>` sets a shelf's remote. `library shelf list` lists shelf names, entry counts, Git status, remotes, and paths. Use `--shelf <name>` with `find`, `list`, `show`, or `check` to limit a command to one shelf. Text output uses `<shelf>/<id>`; JSON keeps `id` bare and adds `shelf`.

Each shelf is an independent Git repository with a remote. The shelf registry, `shelves.json` in the Library's config folder, maps shelf names to absolute paths and remotes on this machine; tests point `XDG_CONFIG_HOME` at a temporary folder so they never touch it. Write entries from the template for their type. The ID is the entry's file name on its shelf. Write a summary that is useful on its own, and keep entries under about 150 lines. Use only tags listed in that shelf's `tags.toml`. Write and commit entries and tags with the `library` write commands: `add`, `edit`, `retype`, `approve`, `archive`, and `tag add`. Every write names its shelf: `add` and `tag add` need `--shelf <name>`. Each commits only the file it changed on its shelf, then syncs that shelf with its remote.

Approval, small fixes, and archiving follow [rule I of the constitution](./CONSTITUTION.md#i-only-the-owner-approves).

## Skills

The Library owns its copy of the engineering skills in `.agents/skills/engineering/`, as the [shared skill layout](./docs/conventions.md#skill-layout) sets out: a change to one may start in any module, and the same change follows in every other module's copy. Code follows [`newspaper-code-structure`](./.agents/skills/engineering/newspaper-code-structure/SKILL.md), and tests follow [`testing-boundaries`](./.agents/skills/engineering/testing-boundaries/SKILL.md).

To add the `.claude/skills/` link for a new skill, run this from the repository root:

```bash
ln -s ../../.agents/skills/<path> .claude/skills/<name>
```

On Windows, enable symlinks before cloning. Turn on Developer Mode and run `git config --global core.symlinks true`. Otherwise, Git checks each link out as a text file.

`grill-me` and `grill-with-docs` are shortcuts for the owner: `grill-me` calls `grilling`, and `grill-with-docs` calls `grilling` with `domain-modeling`. Agents cannot invoke them.

## Documentation

Each fact has one home. Other documents link to the home instead of copying it. Rules live in [CONSTITUTION.md](./CONSTITUTION.md), and the reasons for decisions in the [ADRs](./docs/adr/).

| Document | Purpose and audience | Home of |
| --- | --- | --- |
| [README.md](./README.md) | Getting started with the Library, for a new user | What the Library holds, how to use it, its requirements, and its setup |
| [docs/getting-started.md](./docs/getting-started.md) | A first shelf and entry, for a new user | Installing, a first shelf, a first draft, approving it, and backing up the shelf |
| [docs/conventions.md](./docs/conventions.md) | Shared conventions that every Nautilus module relies on, for contributors to any module; the Library owns its copy | The skill layout and the command-line contract |
| [docs/structure.md](./docs/structure.md) | The Library's design, for contributors | Layout, code structure, entries, statuses, approval, the `library` command with its own error codes, the `library` skill, and Git on shelves |
| [docs/adr/README.md](./docs/adr/README.md) | Architecture decisions, for contributors | When to write an ADR and the list of records |
| [docs/constitution-history.md](./docs/constitution-history.md) | The constitution's history, for contributors | Earlier Sync Impact Reports and whether their follow-ups are open or closed |
| [CHANGELOG.md](./CHANGELOG.md) | Contract changes, for callers and contributors | What each version adds, changes, or removes in commands, options, `--json` fields, and error codes |
| [GLOSSARY.md](./GLOSSARY.md) | Terms, for everyone | Definitions |
| [CONSTITUTION.md](./CONSTITUTION.md) | Mandatory rules, for everyone | The Library's rules, its version, and the newest Sync Impact Report |
| [AGENTS.md](./AGENTS.md) | Entry point, for any agent working in this repository; `CLAUDE.md` links to it | The Nautilus command reference |
| CONTRIBUTING.md | Library-specific conventions, for contributors | Change discipline, the tooling with the compiler flags, the linter, the formatter, the catch rule, and the boundary files, repository files, versions, branches and merge requests, commit messages, entries, skill notes, checks and testing, the merge request checklist, and this map |

## Validation

Install dependencies with `npm ci`. Every Nautilus module has a `typecheck` script (`tsc --noEmit`), a `test` script (`node --test "tests/**/*.test.ts"`), and a `check` script that runs, and stops at the first failure:

1. Any lint steps, such as Oxlint or a link check.
2. The type check.
3. The tests, with the glob `tests/**/*.test.ts`.
4. The module's own command check, when it has one, such as `logbook check`.

No test asserts a fixed version of the module. Tests read the expected version from `package.json`, so a version bump needs no test change.

In the Library, `npm run check` runs the Prettier check (`npm run format:check`), Oxlint (`npm run lint`), the type check, the tests, and `library check`. Oxlint's warning for a source file over 500 lines does not fail the check. Each in-memory fake in `tests/fakes/` passes a contract suite per port that also runs against the real adapter, on a temporary folder or Git repository, as [`testing-boundaries`](./.agents/skills/engineering/testing-boundaries/SKILL.md) requires. Before review, run:

```bash
npm run check
git diff --check
```

`library check` validates frontmatter, sections, ID fields, tags, and links on each shelf. It reports missing shelves and shelves that are not Git repositories. It warns when no shelves are registered. For skill, template, or documentation changes, check links and examples and exercise the changed instructions when practical. Record the checks and results when requesting review. Explain any unrelated failures.

## Merge request checklist

Before requesting review, confirm that:

- [ ] The change is limited to the required files.
- [ ] Relevant instructions, templates, and documentation are up to date.
- [ ] Checks suited to the change have been run, or missing checks are explained.
- [ ] `npm run check` passes, and no entries are committed to the Library.
- [ ] No credentials, personal settings, or machine-specific paths are included.
- [ ] The merge request lists checks, results, and known limitations.
