import { LIST_FIELDS, entryFile, type Entry, type FieldValue, type Frontmatter, type Section } from "./entry.ts";

export function parseFieldValue(key: string, value: string): FieldValue {
  return LIST_FIELDS.has(key)
    ? value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
    : value;
}

export function readFrontmatter(
  raw: string,
  label: string,
  errors: string[],
): {
  frontmatter: Frontmatter;
  frontmatterRaw: string;
  body: string;
} {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  if (lines[0]?.trim() !== "---") {
    errors.push(`${label}: frontmatter must start with ---`);
    return { frontmatter: {}, frontmatterRaw: "", body: raw };
  }
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
  if (end < 0) {
    errors.push(`${label}: frontmatter is missing its closing ---`);
    return { frontmatter: {}, frontmatterRaw: "", body: raw };
  }

  const frontmatter: Frontmatter = {};
  for (const [index, line] of lines.slice(1, end).entries()) {
    if (!line.trim()) continue;
    const colon = line.indexOf(":");
    if (colon < 1) {
      errors.push(`${label}: invalid frontmatter line ${index + 2}`);
      continue;
    }
    const key = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (!key) {
      errors.push(`${label}: invalid frontmatter key on line ${index + 2}`);
      continue;
    }
    if (Object.hasOwn(frontmatter, key)) {
      errors.push(`${label}: duplicate frontmatter field ${JSON.stringify(key)}`);
      continue;
    }
    frontmatter[key] = parseFieldValue(key, value);
  }

  return {
    frontmatter,
    frontmatterRaw: `${lines.slice(0, end + 1).join("\n")}\n`,
    body: lines.slice(end + 1).join("\n"),
  };
}

export type SectionRange = { name: string; start: number; end: number };

const FENCE_PATTERN = /^\s*(`{3,}|~{3,})(.*)$/;

/**
 * Finds the fenced code blocks in Markdown lines. A fence is a run of at least three
 * backticks or tildes; a backtick fence has no backtick after it. A block closes at a
 * fence of the same character that is at least as long and has nothing after it.
 * `inFence` marks each line of a block, fence lines included; `closed` counts the
 * blocks that close.
 */
export function codeFences(lines: string[]): { inFence: boolean[]; closed: number } {
  let opening: string | null = null;
  let closed = 0;
  const inFence = lines.map((line) => {
    const match = line.match(FENCE_PATTERN);
    if (opening === null) {
      if (!match || (match[1][0] === "`" && match[2].includes("`"))) return false;
      opening = match[1];
      return true;
    }
    if (match && match[1][0] === opening[0] && match[1].length >= opening.length && !match[2].trim()) {
      opening = null;
      closed += 1;
    }
    return true;
  });
  return { inFence, closed };
}

function headings(lines: string[]): Array<{ level: number; name: string; line: number }> {
  const { inFence } = codeFences(lines);
  const found: Array<{ level: number; name: string; line: number }> = [];
  for (const [index, line] of lines.entries()) {
    if (inFence[index]) continue;
    const match = line.match(/^\s*(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (match) found.push({ level: match[1].length, name: match[2].trim(), line: index });
  }
  return found;
}

/** Returns each second-level section as a line range of the body: the heading line up to the next section. */
export function sectionRanges(body: string): SectionRange[] {
  const lines = body.split("\n");
  const sectionHeads = headings(lines).filter((heading) => heading.level === 2);
  return sectionHeads.map((heading, index) => ({
    name: heading.name,
    start: heading.line,
    end: sectionHeads[index + 1]?.line ?? lines.length,
  }));
}

export function markdownStructure(body: string): { title: string | null; sections: Section[] } {
  const lines = body.split("\n");
  const found = headings(lines);
  const title = found[0]?.level === 1 && found[0].name ? found[0].name : null;
  const sections = sectionRanges(body).map((range) => ({
    name: range.name,
    content: lines.slice(range.start, range.end).join("\n").trimEnd(),
  }));
  return { title, sections };
}

/** Parses Markdown text into an entry on a shelf. Parse errors are added to `errors`. */
export function parseEntry(shelf: string, id: string, raw: string, errors: string[]): Entry {
  const file = `${shelf}/${entryFile(id)}`;
  const label = `${shelf}/${id}`;
  const parsed = readFrontmatter(raw, label, errors);
  return { shelf, id, file, raw, ...parsed, ...markdownStructure(parsed.body) };
}

function formatFieldValue(value: FieldValue): string {
  return Array.isArray(value) ? value.join(", ") : value;
}

function sameFieldValue(left: FieldValue, right: FieldValue): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

/**
 * Writes `frontmatter` back into the layout of `frontmatterRaw`. Lines of unchanged
 * fields, blank lines, and lines that are not fields stay as they are. A changed field
 * replaces its line, a removed field drops its line, and a new field is added last.
 */
export function serializeFrontmatter(frontmatterRaw: string, frontmatter: Frontmatter): string {
  const lines = frontmatterRaw ? frontmatterRaw.split("\n") : ["---", "---", ""];
  const close = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
  const output = [lines[0]];
  const seen = new Set<string>();
  for (const line of lines.slice(1, close)) {
    const colon = line.indexOf(":");
    const key = colon > 0 ? line.slice(0, colon).trim() : "";
    if (!key || seen.has(key)) {
      output.push(line);
      continue;
    }
    seen.add(key);
    if (!Object.hasOwn(frontmatter, key)) continue;
    const value = frontmatter[key];
    const original = parseFieldValue(key, line.slice(colon + 1).trim());
    output.push(sameFieldValue(original, value) ? line : `${key}: ${formatFieldValue(value)}`);
  }
  for (const [key, value] of Object.entries(frontmatter)) {
    if (!seen.has(key)) output.push(`${key}: ${formatFieldValue(value)}`);
  }
  output.push(...lines.slice(close));
  return output.join("\n");
}

/** Writes an entry back to Markdown, keeping its field order and unchanged text. */
export function serializeEntry(entry: Pick<Entry, "frontmatterRaw" | "frontmatter" | "body">): string {
  return serializeFrontmatter(entry.frontmatterRaw, entry.frontmatter) + entry.body;
}
