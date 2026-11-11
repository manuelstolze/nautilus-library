<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/nautilus/lockup-dark.svg">
    <img src="brand/nautilus/lockup.svg" alt="Nautilus" height="120">
  </picture>
</p>

<hr/>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/lockup-dark.svg">
    <img src="brand/lockup.svg" alt="Nautilus library" height="80">
  </picture>
</p>

The Library holds short, approved entries about what the owner has learned: concepts, how-tos, spike results, reference facts, and troubleshooting notes. Entries can refer to systems, repositories, and externals by ID.

## Responsible for

- Storing, finding, and updating knowledge entries.
- Recording each entry's approval and review date.
- Linking entries to the systems, repositories, and externals they concern.

## Not responsible for

- Running investigations. That belongs in `nautilus-sonar`; the Library stores the results.
- The list of systems and repositories. That belongs in `nautilus-charts`.
- Architecture decisions. They live in each repository's own `docs/adr/`.

The entries and topic tags live in `data/`, a separate local Git repository that the Library ignores. See [docs/structure.md](docs/structure.md#the-data-repository) to set it up.

See [docs/structure.md](docs/structure.md) for the layout, entry types, statuses, and tooling.
