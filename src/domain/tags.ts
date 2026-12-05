import { ID_PATTERN } from "./entry.ts";

export type TagAppend = { ok: true; text: string } | { ok: false; refusal: string };

function escapeTomlString(value: string): string {
  return value.replace(/[\\"\u0000-\u001f\u007f]/g, (character) => {
    switch (character) {
      case "\\":
        return "\\\\";
      case '"':
        return '\\"';
      case "\b":
        return "\\b";
      case "\t":
        return "\\t";
      case "\n":
        return "\\n";
      case "\f":
        return "\\f";
      case "\r":
        return "\\r";
      default:
        return `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`;
    }
  });
}

/**
 * Appends `<name> = "<meaning>"` to the text of a tags.toml file. The original text
 * stays unchanged before the new line.
 */
export function appendTag(
  tagsText: string,
  name: string,
  meaning: string,
  existingTags: ReadonlySet<string>,
): TagAppend {
  if (!ID_PATTERN.test(name)) return { ok: false, refusal: "invalid tag name: use lowercase kebab-case" };
  if (existingTags.has(name)) return { ok: false, refusal: `tag ${JSON.stringify(name)} already exists` };
  if (!meaning.trim()) return { ok: false, refusal: "the tag meaning must not be empty" };
  const separator = tagsText === "" || tagsText.endsWith("\n") ? "" : "\n";
  return { ok: true, text: `${tagsText}${separator}${name} = "${escapeTomlString(meaning)}"\n` };
}
