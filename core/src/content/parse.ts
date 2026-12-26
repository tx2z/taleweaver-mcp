import { parse } from "yaml";
import { zodIssuesMessage } from "../result.js";
import { metaSchema, type ContentDoc, type Section } from "./schema.js";

export interface ContentFile {
  /** Path relative to the pack or rules root, using `/` separators. */
  path: string;
  content: string;
}

export interface ContentProblem {
  path: string;
  message: string;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n([\s\S]*))?$/;

export function splitSections(body: string): Section[] {
  const sections: Section[] = [];
  let heading = "";
  let lines: string[] = [];
  const flush = (): void => {
    const text = lines.join("\n").trim();
    if (heading !== "" || text !== "") sections.push({ heading, text });
  };
  for (const line of body.split(/\r?\n/)) {
    if (line.startsWith("## ")) {
      flush();
      heading = line.slice(3).trim();
      lines = [];
    } else {
      lines.push(line);
    }
  }
  flush();
  return sections;
}

/** Parses one file into a validated document, or returns the reason it is invalid. */
export function parseDocument(file: ContentFile): ContentDoc | ContentProblem {
  const { path } = file;
  const match = FRONTMATTER.exec(file.content);
  if (!match) return { path, message: "missing YAML frontmatter (expected a leading --- block)" };

  let raw: unknown;
  try {
    raw = parse(match[1] ?? "");
  } catch (error) {
    return {
      path,
      message: `invalid YAML frontmatter: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  const meta = metaSchema.safeParse(raw);
  if (!meta.success)
    return { path, message: `invalid frontmatter: ${zodIssuesMessage(meta.error)}` };

  const body = (match[2] ?? "").trim();
  const slash = path.indexOf("/");
  return {
    path,
    dir: slash === -1 ? "" : path.slice(0, slash),
    meta: meta.data,
    body,
    sections: splitSections(body),
  };
}

export function isProblem(result: ContentDoc | ContentProblem): result is ContentProblem {
  return !("meta" in result);
}
