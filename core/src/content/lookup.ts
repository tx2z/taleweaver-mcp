import type { PackLibrary, RulesLibrary } from "./library.js";
import { RESOLUTION_HEADING } from "./puzzle.js";
import type { ContentDoc, MetaType, Section } from "./schema.js";

export const MAX_MATCHES = 5;
/** Most ids listed for the matches beyond the shown ones. */
export const MAX_MORE_IDS = 20;
const EXCERPT_LENGTH = 160;
/** A document longer than this (visible text) is returned as an outline unless one section is asked for. */
export const MAX_FULL_LENGTH = 3000;
const INTRO_LENGTH = 400;

export type ContentSource = "pack" | "rules";

/** An entity as the AI sees it: no puzzle answers, hints or resolution text. */
export interface LookupEntity {
  source: ContentSource;
  id: string;
  type: MetaType;
  name: string;
  tags: string[];
  related: string[];
  /** SRD id to look up for mechanics (a `rules/monsters/<id>.md` entry or an SRD item); never inlined. */
  srd?: string;
  level?: number;
  sections: Section[];
}

export interface LookupMatch {
  source: ContentSource;
  id: string;
  type: MetaType;
  name: string;
  excerpt: string;
}

export interface SectionRef {
  heading: string;
  /** Characters of the section text. */
  size: number;
  /** Heading of the `##` section that holds this `###` subsection. */
  parent?: string;
}

export type LookupResult =
  | { kind: "entity"; entity: LookupEntity }
  /** A long document: `entity.sections` holds only the intro; `headings` are the sections to ask for. */
  | { kind: "outline"; entity: LookupEntity; headings: SectionRef[] }
  | { kind: "no_section"; id: string; headings: SectionRef[] }
  | { kind: "matches"; matches: LookupMatch[]; more: number; moreIds: string[] };

const normalize = (text: string): string =>
  text.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase();

function visibleSections(doc: ContentDoc): Section[] {
  return doc.meta.type === "puzzle"
    ? doc.sections.filter((section) => section.heading !== RESOLUTION_HEADING)
    : doc.sections;
}

function toEntity(source: ContentSource, doc: ContentDoc): LookupEntity {
  const { meta } = doc;
  const entity: LookupEntity = {
    source,
    id: meta.id,
    type: meta.type,
    name: meta.name,
    tags: meta.tags,
    related: meta.related,
    sections: visibleSections(doc),
  };
  if (
    (meta.type === "item" || meta.type === "creature" || meta.type === "npc") &&
    meta.srd !== undefined
  ) {
    entity.srd = meta.srd;
  }
  if (meta.type === "rule") entity.level = meta.level;
  return entity;
}

function visibleBody(doc: ContentDoc): string {
  return visibleSections(doc)
    .map((section) =>
      section.heading === "" ? section.text : `${section.heading}\n${section.text}`,
    )
    .join("\n");
}

function excerpt(body: string, token: string | undefined): string {
  const flat = body.replaceAll(/\s+/g, " ").trim();
  const at = token === undefined ? -1 : normalize(flat).indexOf(token);
  const start = Math.max(0, at - 40);
  const slice = flat.slice(start, start + EXCERPT_LENGTH);
  return `${start > 0 ? "…" : ""}${slice}${start + EXCERPT_LENGTH < flat.length ? "…" : ""}`;
}

/** 3 = name hit, 2 = tag hit, 1 = body hit, 0 = no hit; a hit needs every query token. */
function score(doc: ContentDoc, tokens: readonly string[]): number {
  const hasAll = (text: string): boolean => tokens.every((token) => text.includes(token));
  if (hasAll(normalize(doc.meta.name))) return 3;
  if (hasAll(normalize(doc.meta.tags.join(" ")))) return 2;
  return hasAll(normalize(visibleBody(doc))) ? 1 : 0;
}

const SUBSECTION = /^### (.+)$/;

/** The `###` subsections inside the text of one `##` section. */
function subsections(section: Section): Section[] {
  const found: Section[] = [];
  let current: { heading: string; lines: string[] } | undefined;
  const close = (): void => {
    if (current !== undefined)
      found.push({ heading: current.heading, text: current.lines.join("\n").trim() });
  };
  for (const line of section.text.split("\n")) {
    const heading = SUBSECTION.exec(line)?.[1];
    if (heading === undefined) {
      current?.lines.push(line);
    } else {
      close();
      current = { heading: heading.trim(), lines: [] };
    }
  }
  close();
  return found;
}

/** Name under which the text before the first `##` heading can be asked for. */
export const INTRO_SECTION = "Intro";
const PARENT_SEPARATOR = " > ";

const preambleOf = (entity: LookupEntity): Section | undefined =>
  entity.sections.find((section) => section.heading === "" && section.text !== "");

/** The sections that can be asked for: a long preamble as "Intro", each `##` section and its `###` subsections. */
function headingsOf(entity: LookupEntity): SectionRef[] {
  const preamble = preambleOf(entity);
  return [
    ...(preamble !== undefined && preamble.text.length > INTRO_LENGTH
      ? [{ heading: INTRO_SECTION, size: preamble.text.length }]
      : []),
    ...entity.sections
      .filter((section) => section.heading !== "")
      .flatMap((section) => [
        { heading: section.heading, size: section.text.length },
        ...subsections(section).map((sub) => ({
          heading: sub.heading,
          size: sub.text.length,
          parent: section.heading,
        })),
      ]),
  ];
}

/**
 * The sections asked for: a `##` section whole, the preamble as "Intro", or a `###` subsection (written
 * "Parent > Heading" to pick one among equal headings), returned with its parent in the heading.
 */
function findSections(entity: LookupEntity, wanted: string): Section[] {
  const [parent, child] = wanted.includes(PARENT_SEPARATOR)
    ? wanted.split(PARENT_SEPARATOR, 2).map((part) => normalize(part.trim()))
    : [undefined, normalize(wanted)];
  if (parent === undefined) {
    const top = entity.sections.filter(
      (section) => section.heading !== "" && normalize(section.heading) === child,
    );
    if (top.length > 0) return top;
    const preamble = preambleOf(entity);
    if (preamble !== undefined && child === normalize(INTRO_SECTION))
      return [{ ...preamble, heading: INTRO_SECTION }];
  }
  return entity.sections
    .filter(
      (section) =>
        section.heading !== "" && (parent === undefined || normalize(section.heading) === parent),
    )
    .flatMap((section) =>
      subsections(section)
        .filter((sub) => normalize(sub.heading) === child)
        .map((sub) => ({
          heading: `${section.heading}${PARENT_SEPARATOR}${sub.heading}`,
          text: sub.text,
        })),
    );
}

/** The whole entity when short or without headings, one section when asked for, otherwise the intro and the sections. */
function entityResult(entity: LookupEntity, section: string | undefined): LookupResult {
  if (section !== undefined) {
    const found = findSections(entity, section.trim());
    return found.length > 0
      ? { kind: "entity", entity: { ...entity, sections: found } }
      : { kind: "no_section", id: entity.id, headings: headingsOf(entity) };
  }
  const size = entity.sections.reduce((sum, candidate) => sum + candidate.text.length, 0);
  const first = entity.sections[0];
  if (size <= MAX_FULL_LENGTH || !entity.sections.some((candidate) => candidate.heading !== "")) {
    return { kind: "entity", entity };
  }
  const lead = first?.heading === "" ? first.text : (first?.text.split(/^### /m)[0] ?? "");
  const intro = lead.replaceAll(/\s+/g, " ").trim();
  const cut = intro.length > INTRO_LENGTH ? `${intro.slice(0, INTRO_LENGTH)}…` : intro;
  return {
    kind: "outline",
    entity: { ...entity, sections: [{ heading: first?.heading ?? "", text: cut }] },
    headings: headingsOf(entity),
  };
}

/**
 * Exact id match first (pack, then rules), returned whole, as one `section`, or as an outline when long; otherwise a
 * ranked text search over name, tags and body that lists compact matches.
 */
export function lookup(
  pack: PackLibrary,
  rules: RulesLibrary,
  query: string,
  section?: string,
): LookupResult {
  const trimmed = query.trim();
  const packDoc = pack.byId.get(trimmed);
  if (packDoc) return entityResult(toEntity("pack", packDoc), section);
  const ruleDoc = rules.byId.get(trimmed);
  if (ruleDoc) return entityResult(toEntity("rules", ruleDoc), section);

  const tokens = normalize(trimmed).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { kind: "matches", matches: [], more: 0, moreIds: [] };

  const candidates = [
    ...pack.docs.map((doc) => ({ source: "pack" as const, doc })),
    ...rules.docs.map((doc) => ({ source: "rules" as const, doc })),
  ];
  const ranked = candidates
    .map((candidate) => ({ ...candidate, score: score(candidate.doc, tokens) }))
    .filter((candidate) => candidate.score > 0)
    .sort((a, b) => b.score - a.score);
  const matches = ranked.slice(0, MAX_MATCHES).map(({ source, doc }) => ({
    source,
    id: doc.meta.id,
    type: doc.meta.type,
    name: doc.meta.name,
    excerpt: excerpt(visibleBody(doc), tokens[0]),
  }));
  const rest = ranked.slice(MAX_MATCHES);
  return {
    kind: "matches",
    matches,
    more: rest.length,
    moreIds: rest.slice(0, MAX_MORE_IDS).map(({ doc }) => doc.meta.id),
  };
}
