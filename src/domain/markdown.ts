import { LIST_FIELDS, type Frontmatter, type Section } from "./entry.ts";

export function readFrontmatter(raw: string, label: string, errors: string[]): {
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
    frontmatter[key] = LIST_FIELDS.has(key)
      ? value.split(",").map((item) => item.trim()).filter(Boolean)
      : value;
  }

  return {
    frontmatter,
    frontmatterRaw: `${lines.slice(0, end + 1).join("\n")}\n`,
    body: lines.slice(end + 1).join("\n"),
  };
}

export function markdownStructure(body: string): { title: string | null; sections: Section[] } {
  const lines = body.split("\n");
  let fence: "```" | "~~~" | null = null;
  const headings: Array<{ level: number; name: string; line: number }> = [];
  for (const [index, line] of lines.entries()) {
    const fenceMatch = line.match(/^\s*(```|~~~)/);
    if (fenceMatch) {
      if (!fence) fence = fenceMatch[1] as "```" | "~~~";
      else if (fenceMatch[1] === fence) fence = null;
      continue;
    }
    if (fence) continue;
    const match = line.match(/^\s*(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (match) headings.push({ level: match[1].length, name: match[2].trim(), line: index });
  }

  const title = headings[0]?.level === 1 && headings[0].name ? headings[0].name : null;
  const sectionHeads = headings.filter((heading) => heading.level === 2);
  const sections = sectionHeads.map((heading, index) => {
    const next = sectionHeads[index + 1];
    return {
      name: heading.name,
      content: lines.slice(heading.line, next?.line ?? lines.length).join("\n").trimEnd(),
    };
  });
  return { title, sections };
}
