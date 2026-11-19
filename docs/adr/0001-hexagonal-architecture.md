---
status: accepted
---

# The Library uses lean hexagonal architecture

Every Nautilus module uses lean hexagonal architecture: the core does no I/O, ports exist only at real boundaries, code is organised per command, and each script has one composition root. Each module records the decision in its own ADR. Charts was the pilot (NCH-0003 and Charts ADR 0001); the owner reviewed the pilot and confirmed it before the Library adopted the pattern.

The reasons are that implementation agents write most of the code, so tests must check the boundary; rules used across modules need one shape; and the Bridge needs workflows that can be tested when they interleave I/O, such as asking Charts for a path, creating a worktree, and starting an agent.

In the Library, the core is `src/domain/` (entry rules, parsing, validation, and queries) and `src/commands/` (one use case per command and the port interfaces). The core defines two ports: a store port for Library data and setup, and a Git port for `git init` of `data/`. Adapters in `src/adapters/` handle files, Git, and the terminal. `scripts/library.ts` is the composition root.

## Considered options

- **Functional core and imperative shell.** Rejected: the Bridge's decisions depend on intermediate I/O results, so its shell would grow into a thick, untested script.
- **Classic layers.** Rejected: use cases import the real store and Git directly, so they stay tied to I/O and still need temporary folders to test.
- **Full hexagonal**, with interfaces inside the core as well. Rejected as ceremony: ports only at real boundaries give the same testability.
- **Vertical slices only.** Rejected: slices decide where files go but set no I/O boundary, so rules and I/O can mix again. The use cases are still organised per command.
- **A pattern chosen per module.** Rejected: without one shared rule there is no shared check, and agents would have to learn each module's shape.

## Consequences

- [Constitution rule VI](../../CONSTITUTION.md#vi-the-core-does-no-io) states the rule, and `tests/architecture.test.ts` enforces it with an allowlist.
- Use cases are tested with an in-memory store and a fake Git adapter. Whether these fakes need shared tests against the real adapters is an open question.
- The Library defines exactly two ports: `LibraryStore` and `GitRepository`.
