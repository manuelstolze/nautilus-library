export type CommitAction = "add" | "edit" | "small-fix" | "retype" | "approve" | "archive" | "tag-add" | "start-shelf";

/** The commit message for a write on a shelf, as CONTRIBUTING.md sets out. */
export function commitMessage(action: CommitAction, id: string, extra?: string): string {
  switch (action) {
    case "add":
      return `📝 docs(library): draft ${id}`;
    case "edit":
      return `📝 docs(library): change ${id}`;
    case "small-fix":
      return `✏️ fix(library): small fix in ${id}`;
    case "retype":
      return `📝 docs(library): retype ${id} as ${extra ?? ""}`;
    case "approve":
      return `📝 docs(library): approve ${id}`;
    case "archive":
      return `📝 docs(library): archive ${id}`;
    case "tag-add":
      return `📝 docs(library): add tag ${id}`;
    case "start-shelf":
      return `🎉 chore(library): start shelf ${id}`;
  }
}
