# Contributing to [project name]

[Describe what this repository produces and who may be affected by changes.]
Keep changes focused, clear, and safe to review.

## Scope and change discipline

- Make small changes that address one concern.
- Edit the files that produce the intended result.
- Preserve required template syntax, parameters, and path substitutions.
- Check generated output when you change template parameters, paths, or source files.
- Update the relevant README or user guide when setup or user-facing behavior changes.
- Do not commit credentials, personal settings, or machine-specific paths.
- Keep generated test output and other temporary files out of commits.

[Add or remove rules to match this project's files and build process.]

## Branches and issues

Use the related [issue tracker] issue when the work has one. [State whether small maintenance changes need an issue.] Include the issue key in the branch name when one is available.

Use this branch name format:

```text
<type>/<ISSUE-KEY>_<short-description>
```

Use `[allowed branch types]` as the type. Use a lowercase, hyphen-separated description. Use `[fallback issue key]` for maintenance work without a specific issue. Do not use other types unless the project allows them.

Examples:

```text
[branch type]/[ISSUE-KEY]_add-contributing
[branch type]/[ISSUE-KEY]_handle-empty-name
```

## Commit messages

Use this format:

```text
<type>(<ISSUE-KEY>): <imperative subject>
```

Use the issue key as the scope. Use `[fallback issue key]` for maintenance work without a specific issue. Keep the subject at 72 characters or fewer. Use imperative wording and do not end the subject with a period. Do not use emojis in commit messages.

For example:

```text
docs([fallback issue key]): add contribution rules
fix([ISSUE-KEY]): handle empty name
```

Use a commit body to explain why a non-obvious change is needed. Wrap body lines at 72 characters. Reference related issues in the footer when known.

[Add any project-specific commit rules, such as required trailers.]

## Local checks

Run checks that match the files you changed. Review the relevant source files and configuration. Check that parameters, substituted values, and generated paths work as expected.

[Name any project-specific check commands here.]

If a check creates output files or directories:

- Check that the output path does not contain work you need.
- Review the generated output.
- Remove only the output created by that check.
- Do not commit generated test output.

Run a whitespace check before committing:

```bash
git diff --check
```

Do not run unrelated test suites for changes that do not affect them. Record any relevant check that could not run and why.

## Templates and generated content

[Keep this section if the repository contains templates or generated files.]

Treat `[source directory]` as source content for generated files. Keep documentation for users of the generated result with that source when needed. Keep this guide focused on work in this repository.

Do not replace template expressions with fixed values unless the template must use a fixed value. Do not include secrets in templates or generated files. Review changes to CI, deployment, and configuration files for their effects on generated results.

## Merge requests

Use a merge request for normal changes. Check the project settings and select the correct target branch. Do not push directly to a protected branch unless an authorized maintainer must handle an exceptional recovery or release.

A merge request should describe:

- what changed and why;
- which templates, files, or generated results are affected;
- checks that ran and their results;
- known limits, follow-up work, and deployment effects, when relevant.

Keep the merge request title free of emojis. Use this description structure:

```markdown
## ✨ Summary

<1-3 sentences describing what changed and why>

## 📋 Changes

- <change, validation result, or open point>
```

Before requesting review, check that the change is limited to the intended files, no secrets or temporary output are included, relevant checks ran, and the merge request description lists open points.
