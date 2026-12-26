/** An entity with a display name and optional translations by language code. */
export interface Named {
  name: string;
  names?: Readonly<Record<string, string>> | undefined;
}

/** The display name in a language code such as `es` or `pt-BR` (its base language counts); the entity's own name when there is none. */
export function localizedName(entity: Named, language: string): string {
  return entity.names?.[language] ?? entity.names?.[language.split("-")[0] ?? ""] ?? entity.name;
}
