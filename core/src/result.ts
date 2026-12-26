import type { z } from "zod";

export interface DomainError<C extends string> {
  code: C;
  message: string;
}

export type Result<T, C extends string = string> =
  { ok: true; value: T } | { ok: false; error: DomainError<C> };

export function ok<T>(value: T): { ok: true; value: T } {
  return { ok: true, value };
}

export function err<C extends string>(
  code: C,
  message: string,
): { ok: false; error: DomainError<C> } {
  return { ok: false, error: { code, message } };
}

/** Joins zod issues into one message: `path: problem; path: problem`. */
export function zodIssuesMessage(error: z.ZodError): string {
  return error.issues
    .map((issue) =>
      issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message,
    )
    .join("; ");
}
