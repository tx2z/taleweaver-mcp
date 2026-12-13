import type { PackLibrary, RulesLibrary } from "./library.js"
import { RESOLUTION_HEADING } from "./puzzle.js"
import type { ContentDoc, MetaType, Section } from "./schema.js"

export const MAX_MATCHES = 5
const EXCERPT_LENGTH = 160

export type ContentSource = "pack" | "rules"

/** An entity as the AI sees it: no puzzle answers, hints or resolution text. */
export interface LookupEntity {
  source: ContentSource
  id: string
  type: MetaType
  name: string
  tags: string[]
  related: string[]
  /** SRD id to look up for mechanics (a `rules/monsters/<id>.md` entry or an SRD item); never inlined. */
  srd?: string
  level?: number
  sections: Section[]
}

export interface LookupMatch {
  source: ContentSource
  id: string
  type: MetaType
  name: string
  excerpt: string
}

export type LookupResult =
  { kind: "entity"; entity: LookupEntity } | { kind: "matches"; matches: LookupMatch[]; more: number }

const normalize = (text: string): string => text.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase()

function visibleSections(doc: ContentDoc): Section[] {
  return doc.meta.type === "puzzle"
    ? doc.sections.filter((section) => section.heading !== RESOLUTION_HEADING)
    : doc.sections
}

function toEntity(source: ContentSource, doc: ContentDoc): LookupEntity {
  const { meta } = doc
  const entity: LookupEntity = {
    source,
    id: meta.id,
    type: meta.type,
    name: meta.name,
    tags: meta.tags,
    related: meta.related,
    sections: visibleSections(doc),
  }
  if ((meta.type === "item" || meta.type === "creature" || meta.type === "npc") && meta.srd !== undefined) {
    entity.srd = meta.srd
  }
  if (meta.type === "rule") entity.level = meta.level
  return entity
}

function visibleBody(doc: ContentDoc): string {
  return visibleSections(doc)
    .map((section) => (section.heading === "" ? section.text : `${section.heading}\n${section.text}`))
    .join("\n")
}

function excerpt(body: string, token: string | undefined): string {
  const flat = body.replaceAll(/\s+/g, " ").trim()
  const at = token === undefined ? -1 : normalize(flat).indexOf(token)
  const start = Math.max(0, at - 40)
  const slice = flat.slice(start, start + EXCERPT_LENGTH)
  return `${start > 0 ? "…" : ""}${slice}${start + EXCERPT_LENGTH < flat.length ? "…" : ""}`
}

/** 3 = name hit, 2 = tag hit, 1 = body hit, 0 = no hit; a hit needs every query token. */
function score(doc: ContentDoc, tokens: readonly string[]): number {
  const hasAll = (text: string): boolean => tokens.every((token) => text.includes(token))
  if (hasAll(normalize(doc.meta.name))) return 3
  if (hasAll(normalize(doc.meta.tags.join(" ")))) return 2
  return hasAll(normalize(visibleBody(doc))) ? 1 : 0
}

/** Exact id match first (pack, then rules); otherwise a ranked text search over name, tags and body. */
export function lookup(pack: PackLibrary, rules: RulesLibrary, query: string): LookupResult {
  const trimmed = query.trim()
  const packDoc = pack.byId.get(trimmed)
  if (packDoc) return { kind: "entity", entity: toEntity("pack", packDoc) }
  const ruleDoc = rules.byId.get(trimmed)
  if (ruleDoc) return { kind: "entity", entity: toEntity("rules", ruleDoc) }

  const tokens = normalize(trimmed).split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return { kind: "matches", matches: [], more: 0 }

  const candidates = [
    ...pack.docs.map((doc) => ({ source: "pack" as const, doc })),
    ...rules.docs.map((doc) => ({ source: "rules" as const, doc })),
  ]
  const ranked = candidates
    .map((candidate) => ({ ...candidate, score: score(candidate.doc, tokens) }))
    .filter((candidate) => candidate.score > 0)
    .sort((a, b) => b.score - a.score)
  const matches = ranked.slice(0, MAX_MATCHES).map(({ source, doc }) => ({
    source,
    id: doc.meta.id,
    type: doc.meta.type,
    name: doc.meta.name,
    excerpt: excerpt(visibleBody(doc), tokens[0]),
  }))
  return { kind: "matches", matches, more: ranked.length - matches.length }
}
