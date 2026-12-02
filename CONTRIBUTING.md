# Contributing to nautilus-library

nautilus-library is the knowledge catalog of Nautilus. Read [the README](./README.md), [the constitution](./CONSTITUTION.md), and [the structure](./docs/structure.md) before contributing. The constitution's rules are mandatory; this guide holds the conventions. New to the Library? Start with [the getting-started guide](./docs/getting-started.md).

## Scope and change discipline

- Keep changes small, focused, and easy to review.
- Read the relevant instructions, skills, templates, and documents before changing them.
- Update documentation when a change affects how the module is used.
- Check changes with commands or examples suited to the files changed.
- Do not commit credentials, secrets, personal settings, or machine-specific paths.

## Branches and merge requests

Use a branch for changes that will be shared for review. Use this branch format:

```text
<type>/<optional-issue-number>-<short-description>
```

Use a lowercase, hyphen-separated description. Omit the issue number when there is no issue.

Examples:

```text
feat/add-section-filter
fix/9-check-entry-links
docs/add-troubleshooting-template
```

When using a shared remote, open a merge request (a GitHub pull request) before merging. Keep it focused and explain why the change is needed. List the checks you ran and any known limitations.

## Commit messages

Use an emoji-prefixed conventional commit header:

```text
<emoji> <type>(<scope>): <imperative subject>
```

Examples:

```text
✨ feat(library): add stale filter
✏️ fix(library): typo in node-setup
📝 docs(templates): clarify spike sections
```

Use this type and emoji mapping:

| Emoji | Type | Use for |
| --- | --- | --- |
| ✨ | `feat` | A new feature |
| 🐛 | `fix` | A bug fix |
| 📝 | `docs` | Documentation-only changes |
| ✏️ | `fix` | A typo or wording fix in content, used instead of 🐛 |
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

Include exactly one matching emoji and type. Use `library` as the scope, or a narrower one such as `skill` or `docs`. Keep each commit focused. Keep the header at 72 characters or fewer, including the emoji and scope. Keep body lines at 72 characters or fewer. Use a command in the subject, such as `add` or `fix`, and do not end it with a period. Explain why the change is needed in the body when the subject does not make it clear.

## Entries

Read [docs/structure.md](./docs/structure.md) for entry types, sections, fields, and statuses. Follow the [library skill](./.agents/skills/library/SKILL.md) when finding, writing, or archiving entries.

Entries and topic tags live only on shelves, as [rule II of the constitution](./CONSTITUTION.md#ii-entries-live-only-on-shelves) sets out. Create a shelf from the Library root:

```bash
library init <name>
```

The first shelf is the default. Use `--default` to select another one. `library shelves` lists shelf names, default status, entry counts, and Git status. Use `--shelf <name>` with `find`, `list`, `show`, or `check` to limit a command to one shelf. Text output uses `<shelf>/<id>`; JSON keeps `id` bare and adds `shelf`.

Each shelf is an independent local Git repository. The ignored `local/shelves.toml` file maps shelf names to absolute paths. Write entries from the template for their type. The ID is the entry's file name on its shelf. Write a summary that is useful on its own, and keep entries under about 150 lines. Use only tags listed in that shelf's `tags.toml`. Write and commit entries and tags with the `library` write commands: `add`, `edit`, `retype`, `approve`, `archive`, and `tag add`. Each commits only the file it changed on its shelf.

Approval, small fixes, and archiving follow [rule I of the constitution](./CONSTITUTION.md#i-only-the-owner-approves).

## Skills

Skills live in `.agents/skills/`. Claude Code uses the tracked relative links in
`.claude/skills/`. To add a link for a new skill, run this from the repository root:

```bash
ln -s ../../.agents/skills/<path> .claude/skills/<name>
```

On Windows, enable symlinks before cloning. Turn on Developer Mode and run
`git config --global core.symlinks true`. Otherwise, Git checks each link out as a
text file.

The engineering skills in `.agents/skills/engineering/` are copies from nautilus-bridge. Change them in the Bridge first, then copy the folder unchanged from the Library root:

```bash
rsync -a --delete --exclude newspaper-code-structure "$NAUTILUS_HOME/nautilus-bridge/.agents/skills/engineering/" .agents/skills/engineering/
```

The command leaves out `newspaper-code-structure`, because the Library adopts it in its own change.

`grill-me` and `grill-with-docs` are shortcuts for the owner: `grill-me` calls `grilling`, and `grill-with-docs` calls `grilling` with `domain-modeling`. Agents cannot invoke them.

## Tooling

The tooling is written in TypeScript. It needs Node 26 or later, which runs the TypeScript files directly by stripping their types. Use only syntax that Node can strip: `tsconfig.json` sets `erasableSyntaxOnly`, so the type check rejects, for example, enums and parameter properties. The TypeScript and `@types/node` versions follow the [shared Nautilus toolchain](https://github.com/manuelstolze/nautilus-bridge/blob/main/docs/overview.md#toolchain). Install dependencies once with:

```bash
npm ci
```

`bin/library.js` is the `library` command. It is plain JavaScript, so it can check the Node version before it loads the TypeScript files; the [README](./README.md#setup) shows how to link it into `~/.local/bin`.

Keep production code under `src/`, the entry point in `scripts/`, and tests under `tests/`. Use `node:test` for tests. Add a runtime dependency only when the standard library is not enough, and commit `package-lock.json` with it.

## Versions

The Library has a semantic version in `package.json`, which `library --version` and `library describe --json` report. The version is the version of the Library's contract: its commands, options, `--json` fields, and error codes ([docs/structure.md](./docs/structure.md#errors-and-exit-codes)).

- **Major:** a command, option, `--json` field, or error code is removed or changes its meaning.
- **Minor:** a command, option, `--json` field, or error code is added.
- **Patch:** a change that callers cannot see, such as a fix or a documentation change.

A change that changes the contract sets the new version in `package.json` in its merge request. After the merge, the [`tag-version` workflow](./.github/workflows/tag-version.yml) tags `main` with `v<version>`; do not tag by hand.

## Validation

Run checks that match the files you changed. From the repository root, check for whitespace errors with:

```bash
git diff --check
```

Run the type check, the tests, and the library check with:

```bash
npm run check
```

`library check` validates frontmatter, sections, ID fields, tags, and links on each shelf. It reports missing shelves and shelves that are not Git repositories. It warns when no shelves are registered or when the unused `data/` folder remains. For skill, template, or documentation changes, check links and examples and exercise the changed instructions when practical. Record the checks and results when requesting review. Explain any unrelated failures.

## Merge request checklist

Before requesting review, confirm that:

- [ ] The change is limited to the required files.
- [ ] Relevant instructions, templates, and documentation are up to date.
- [ ] Checks suited to the change have been run, or missing checks are explained.
- [ ] `npm run check` passes, and no entries are committed to the Library.
- [ ] No credentials, personal settings, or machine-specific paths are included.
- [ ] The merge request lists checks, results, and known limitations.
