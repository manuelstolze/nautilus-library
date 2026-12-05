---
status: accepted
---

# Lint with type-aware Oxlint

The type check alone lets a forgotten `await`, a promise passed where a callback is expected, and a `switch` that misses a case reach `main`. The Library lints its TypeScript and JavaScript with Oxlint and its type-aware checker, `oxlint --type-aware .` with `oxlint-tsgolint`, configured in `.oxlintrc.json`, as the first lint step of `npm run check`. `no-floating-promises`, `no-misused-promises`, and `switch-exhaustiveness-check` fail the check, with the `node:test` functions known to be safe to call without `await`. `max-lines` warns about a file in `src` or `scripts` over 500 lines without failing the check, so a large file is visible but can be split in its own change. Every Nautilus module uses the same linter and the same settings, so a contributor meets one set of rules everywhere.

## Considered options

- **Oxlint with its type-aware checker (chosen).** It runs the type-aware rules fast enough to run on every check, and its type-aware checker is built on the same native TypeScript 7 compiler that the type check uses.
- **ESLint with typescript-eslint.** Rejected: its type-aware rules need the TypeScript compiler's JavaScript API, a second toolchain beside TypeScript 7, and it is much slower on every check.
- **No linter, only stricter compiler flags.** Rejected: the compiler flags catch unused code and fallthrough, but not floating promises or a `switch` that misses a case.
- **`max-lines` as an error.** Rejected: `src/adapters/cli.ts` is longer than 500 lines, and splitting it is a separate change; a warning keeps it visible without blocking every check.
