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

**Type**:
The kind of an entry, which fixes its sections.
_Avoid_: Category, kind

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
An entry that an agent wrote or changed and the owner has not approved yet. It is findable but unconfirmed.
_Avoid_: Proposal, pending entry

**Capture**:
Writing a draft into the review queue.
_Avoid_: save, log

**Unrequested draft**:
A draft that an agent wrote without being asked.
_Avoid_: auto entry, suggestion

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
An independent set of entries and tags in its own local Git repository, named by the owner, for example `work`.
_Avoid_: store, scope, space

**Default shelf**:
The shelf a new entry goes to unless another is named.
