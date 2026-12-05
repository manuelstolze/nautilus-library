# Nautilus Library

The Library is the knowledge catalog for short entries about what the owner has learned.

## Language

**Owner**:
The one person whose knowledge the Library holds and the only one who approves entries.
_Avoid_: User, admin

**Entry**:
One piece of knowledge in one Markdown file.
_Avoid_: Note, article, page, record

**Entry ID**:
The lowercase kebab-case name of an entry, equal to its file name.
_Avoid_: Slug, file name

**Qualified ID**:
An entry ID with its shelf, written `<shelf>/<id>`, for example `work/node-setup`. It names one entry when the bare ID is on more than one shelf.
_Avoid_: full ID, path

**Type**:
The kind of an entry, which fixes its sections.
_Avoid_: Category, kind

**Concept**:
An entry that explains what something is and how it works.
_Avoid_: explanation, overview

**How-to**:
An entry that gives the steps to reach one goal and how to check it.
_Avoid_: guide, tutorial, recipe

**Spike**:
An entry that records a question, its answer, the evidence, and the answer's limits, often from a Sonar investigation.
_Avoid_: investigation, research note

**Reference**:
An entry that holds facts and their source.
_Avoid_: fact sheet, lookup

**Troubleshooting**:
An entry that links a symptom to its cause and fix.
_Avoid_: bug note, runbook

**Contact**:
An entry about a person, who they are and what to ask them about.
_Avoid_: person, owner, stakeholder

**Meeting**:
An entry that records one dated meeting's topics, decisions, and actions.
_Avoid_: minutes, notes

**Attendee**:
A person named at a meeting who has no contact entry.

**Snippet**:
An entry that holds reusable code or a command and its purpose.
_Avoid_: gist, script

**Status**:
Whether an entry is a draft, approved, or archived.
_Avoid_: State

**Draft**:
An entry that is new or changed in meaning and that the owner has not approved yet. It is findable but unconfirmed.
_Avoid_: Proposal, pending entry

**Capture**:
Writing a draft into the review queue.
_Avoid_: save, log

**Unrequested draft**:
A draft that an agent wrote without being asked.
_Avoid_: auto entry, suggestion

**Origin**:
The entry field that marks an unrequested draft with `agent`. Other entries have no origin.
_Avoid_: author, source

**Approval**:
The owner's explicit confirmation of an entry, which sets its review date.
_Avoid_: Sign-off, acceptance

**Review date**:
The date of an entry's latest approval.
_Avoid_: Last updated, modified date

**Review queue**:
All drafts waiting for the owner's review, across sessions.
_Avoid_: Inbox, backlog

**Small fix**:
An edit that keeps an entry's meaning, such as a typo, formatting, or a broken link, and needs no new approval.
_Avoid_: Minor change

**Archived entry**:
An entry that is no longer valid but is kept, and may name the entry that replaces it.
_Avoid_: Deleted entry

**Stale entry**:
An approved entry whose review date is older than a chosen number of months.
_Avoid_: Outdated entry

**Tag**:
A topic from the tag list of the entry's own shelf. Tags on one shelf do not apply to another. It is not a repository tag in Charts.
_Avoid_: Label, category

**Shelf**:
An independent set of entries and tags in its own Git repository with a shelf remote, named by the owner, for example `work`. A shelf never lies inside the Library's own repository. Every write names its shelf.
_Avoid_: store, scope, space

**Shelf registry**:
The per-machine file `shelves.json` in the Library's config folder, `${XDG_CONFIG_HOME:-~/.config}/nautilus-library/`, that maps shelf names to their paths and shelf remotes. It is never committed.
_Avoid_: config file, shelf list

**Shelf remote**:
The Git remote that a shelf records in the shelf registry and uses as its `origin`. It backs up the shelf and sets it up on another machine, and it is kept private because a shelf can hold contacts.
_Avoid_: backup, upstream

**Shelf sync**:
Bringing a shelf and its shelf remote together by Git alone: fast-forward from the remote, then push local commits, never merging or pushing with force. Reads sync shelves that are due, and a write syncs the shelf it changed; a failed sync only warns.
_Avoid_: pull, push, backup

**Project-document template**:
A starting point for a repository's constitution or contribution guide, provided by the Library.
_Avoid_: entry template, project template

**Module owner**:
The person who governs a Nautilus module's mandatory rules and approves changes to them. Each module has one; the module owner approves a change to that module's constitution through the `update-constitution` skill. In the Library, this is the owner.
_Avoid_: repository owner, maintainer
