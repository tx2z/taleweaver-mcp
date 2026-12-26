const ARTICLES = new Set(["el", "la", "los", "las", "un", "una", "unos", "unas", "the", "a", "an"]);

const stripAccents = (text: string): string => text.normalize("NFD").replaceAll(/\p{M}/gu, "");

/** Lowercases, removes accents (except the tilde of ñ, which is a different letter than n), punctuation and Spanish/English articles, and collapses whitespace. */
export function normalizeAnswer(answer: string): string {
  return answer
    .toLowerCase()
    .normalize("NFC")
    .split("ñ")
    .map(stripAccents)
    .join("ñ")
    .replaceAll(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((word) => word !== "" && !ARTICLES.has(word))
    .join(" ");
}

/** True when the normalized answer equals any normalized accepted answer; an empty answer never matches. */
export function isAnswerCorrect(answer: string, accepted: readonly string[]): boolean {
  const normalized = normalizeAnswer(answer);
  return (
    normalized !== "" && accepted.some((candidate) => normalizeAnswer(candidate) === normalized)
  );
}
