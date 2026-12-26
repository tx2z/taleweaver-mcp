import type { ContentFile } from "../../src/content/index.js";

interface DocOptions {
  type?: string;
  name?: string;
  extra?: string;
  related?: string;
  body?: string;
}

export function doc(path: string, id: string, options: DocOptions = {}): ContentFile {
  const {
    type = "location",
    name = id,
    extra = "",
    related = "",
    body = "## Description\n\nText.",
  } = options;
  const content = `---\nid: ${id}\ntype: ${type}\nname: ${name}\ntags: [tag]\nrelated: [${related}]\n${extra}---\n\n${body}\n`;
  return { path, content };
}

export const rule = (
  dir: string,
  id: string,
  level = 1,
  body = `# ${id}\n\nText of ${id}.`,
): ContentFile =>
  doc(`${dir}/${id}.md`, id, { type: "rule", extra: `level: ${String(level)}\n`, body });

export const packFile = (): ContentFile =>
  doc("pack.md", "pack", {
    type: "pack",
    name: "Test Pack",
    extra: "language: en\n",
    body: "# T\n\nTagline.\n\n## Premise\n\nFirst para.\n\nSecond.",
  });

export const puzzleFile = (id = "echo"): ContentFile =>
  doc(`puzzles/${id}.md`, id, {
    type: "puzzle",
    name: "Echo Riddle",
    extra:
      'answers: ["echo", "an echo"]\nhints:\n  - text: "Think of caves."\n  - text: "It repeats."\n    requires: { kind: skill, name: investigation, dc: 12 }\n',
    body: "## Description\n\nI speak without a mouth.\n\n## Resolution\n\nThe echo fades.",
  });
