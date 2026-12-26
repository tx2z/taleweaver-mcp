/** A failure the AI can act on; the message says what to fix. Returned to the client as a tool error. */
export class ToolError extends Error {
  override name = "ToolError";
}

/** Name, code and message of an error: what is safe to log (no request, headers or token). */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) {
    return "non-error value thrown";
  }
  const code: unknown = "code" in error ? error.code : undefined;
  const suffix =
    typeof code === "string" || typeof code === "number" ? ` [code ${String(code)}]` : "";
  return `${error.name}${suffix}: ${error.message}`;
}
