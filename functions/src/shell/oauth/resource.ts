/** Path of the MCP endpoint, the only protected resource of this server. */
export const MCP_PATH = "/mcp";

/** The protected resource URL (the MCP endpoint) of the server whose origin is `issuerUrl`. */
export const mcpResourceUrl = (issuerUrl: URL): URL => new URL(MCP_PATH, issuerUrl);

/** A resource identifier without its fragment and without one trailing slash, the form in which resources are compared. */
export function normalizeResource(resource: string | URL): string {
  const text = String(resource);
  const hash = text.indexOf("#");
  return (hash === -1 ? text : text.slice(0, hash)).replace(/\/$/, "");
}

/** Parses the public origin of the server: a URL with no path (other than "/"), query or fragment. */
export function parseIssuerUrl(text: string): URL {
  const url = new URL(text);
  if (url.pathname !== "/" || url.search !== "" || url.hash !== "") {
    throw new Error(
      `The public base URL must be an origin without path, query or fragment: ${text}`,
    );
  }
  return url;
}
