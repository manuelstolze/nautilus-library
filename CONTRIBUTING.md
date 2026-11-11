# Contributing to nautilus-library

nautilus-library is the knowledge catalog of Nautilus. Read [the README](./README.md) and [the structure](./docs/structure.md) before contributing.

## Scope and change discipline

- Keep changes small, focused, and easy to review.
- Read the relevant instructions, skills, templates, and documents before changing them.
- Keep the module within its responsibilities in the README. Work that belongs to another module goes there.
- Update documentation when a change affects how the module is used.
- Check changes with commands or examples suited to the files changed.
- Do not commit credentials, secrets, personal settings, or machine-specific paths.

## Branches and pull requests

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

When using a shared remote, open a pull request before merging. Keep it focused and explain why the change is needed. List the checks you ran and any known limitations.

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

Entries and topic tags live in `data/`. `data/` is its own local Git repository without a remote, and the Library ignores it. Set it up once from the Library root:

```bash
npm run library -- init
```

Commit entries and tag changes in the `data/` repository with `git -C data`, not in the Library.

Create entries from the template of their type. Keep one entry per file in `data/entries/`. The file name is the ID. Write a summary that is useful on its own, and keep entries under about 150 lines. Use only tags listed in `data/tags.toml`.

Only the owner approves. Agents write drafts and ask the owner to approve them before the session ends. Small fixes to approved entries do not need a new approval: typos, wording that keeps the meaning, formatting, and broken links. Name the fix in the commit message in `data/`. A change in meaning sets the entry back to `draft`. Archive entries instead of deleting them.

## Skills

Skills live in `.agents/skills/`. For Claude Code, link them into the ignored `.claude/skills/`:

```bash
mkdir -p .claude/skills
for skill in .agents/skills/library .agents/skills/engineering/*; do
  ln -sfn "../../$skill" ".claude/skills/$(basename "$skill")"
done
```

## Tooling

The tooling is written in TypeScript. It needs Node 20 or later. Install dependencies once with:

```bash
npm install
```

Keep scripts under `scripts/` and tests under `tests/`. Use `node:test` for tests. Add a runtime dependency only when the standard library is not enough, and commit `package-lock.json` with it.

## Validation

Run checks that match the files you changed. From the repository root, check for whitespace errors with:

```bash
git diff --check
```

Run the type check, the tests, and the library check with:

```bash
npm run check
```

`library check` validates frontmatter, sections, ID fields, tags, and links. It warns when `data/` is missing or is not a Git repository. For skill, template, or documentation changes, check links and examples and exercise the changed instructions when practical. Record the checks and results when requesting review. Explain any unrelated failures.

## Pull request checklist

Before requesting review, confirm that:

- [ ] The change is limited to the required files.
- [ ] Relevant instructions, templates, and documentation are up to date.
- [ ] Checks suited to the change have been run, or missing checks are explained.
- [ ] `npm run check` passes, and no entries are committed to the Library.
- [ ] No credentials, personal settings, or machine-specific paths are included.
- [ ] The pull request lists checks, results, and known limitations.
