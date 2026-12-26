# Remote MCP server rules

Rules for a remote MCP server, whatever the language or host. They follow the Model Context Protocol specification
revision 2026-07-28. A rule marked (policy) is stricter than the specification or is not stated by it.

## Transport

- One endpoint, Streamable HTTP, POST only; answer GET and DELETE with 405 (policy).
- Stateless: never mint or echo `Mcp-Session-Id`, no resumable streams (policy). Closing an SSE stream means
  cancellation; send no independent JSON-RPC requests on a stream; answer a notification POST with 202.
- Validate `Origin` on every request against an allow-list and answer 403 to a present one that is not listed. Never
  allow-list the `null` origin (policy). A request without `Origin` still needs a valid token.
- `MCP-Protocol-Version` and `Mcp-Method` are required on every request and `Mcp-Name` on `tools/call`,
  `resources/read` and `prompts/get`. Answer 400 with JSON-RPC `-32020` when one is missing or differs from the body,
  400 with `-32022` for an unsupported version, 404 with `-32601` for an unknown method.
- Implement `server/discover`; answer 400 with `-32021` when a required client capability is missing.

## Authorization

- Serve RFC 9728 protected resource metadata.
- Validate the access token on every request, never once per connection: verify the signature with a fixed algorithm
  allow-list that never includes `none`, or use RFC 7662 introspection; check `iss`, `exp`, `nbf` and the audience.
  - `iss` equals an authorization server listed in the server's own protected resource metadata. The JWKS URL comes
    from that issuer's RFC 8414 metadata, never from token headers (`jku`, `x5u`, `jwk`).
  - Introspection requires `active: true` and the same `iss`, audience and `exp` checks.
  - Answer 401 with `WWW-Authenticate` (`resource_metadata`,
    `scope`) for a missing, invalid or expired token; answer 403 `insufficient_scope` listing every needed scope in one
    challenge. Account for scope hierarchies.
- Accept only tokens issued for this server (RFC 8707 resource, audience); never accept another token or pass a
  client's token to an upstream API. Tokens travel only in `Authorization: Bearer`, never in the query string.
- The MCP endpoint and every authorization endpoint use HTTPS (policy for the MCP endpoint in production).
- Never log `Authorization`, cookies, authorization codes, `code_verifier` or tokens.
- No `offline_access` in challenges or `scopes_supported`; no wildcard scopes (policy). A destructive tool needs its
  own scope (policy).
- Client registration: prefer Client ID Metadata Documents; Dynamic Client Registration is deprecated.
  - A `client_id` that is a URL must equal the URL the document was fetched from, and the redirect URIs must match
    the document exactly.
  - With Dynamic Client Registration enabled: redirect URIs are HTTPS or a loopback IP literal and matched exactly,
    and registration is rate-limited (policy).
- When the project hosts its own authorization server:
  - OAuth 2.1 and RFC 8414 (or OIDC) discovery; advertise `code_challenge_methods_supported` with `S256` and
    `authorization_response_iss_parameter_supported`, and send `iss` (RFC 9207).
  - Exact redirect URI match against registered values; redirect URIs are HTTPS or a loopback IP literal.
- When the server proxies to a third-party authorization server, it shows its own consent screen per client before
  redirecting upstream. The consent is stored per user, `client_id` and redirect URI.
- Every server with a consent or redirect step:
  - `state` is single-use, short-lived and random; consent cookies are `__Host-` prefixed, `Secure`, `HttpOnly` and
    `SameSite=Lax` (spec MUST for proxy servers; policy otherwise).
  - Every consent screen shows the client name, the `client_id` host and the redirect URI host (policy), carries an
    anti-CSRF token and sends `frame-ancestors 'none'`; it warns on a localhost redirect URI (policy).

## Tools

- Tool names are unique, 1 to 128 characters of `A-Za-z0-9_.-` (policy). The tool set does not vary per connection.
- Server `instructions` and the names, descriptions and schemas of tools, prompts and resources are static text
  written in the code, never user or third-party data.
- `inputSchema` is a valid JSON Schema object, generated from the schema that validates the input at the edge; set
  `additionalProperties: false` (policy; the specification asks it only for tools without arguments).
- A tool that declares `outputSchema` returns `structuredContent` that conforms to it and a text block that repeats it (policy).
- Set annotations explicitly: `destructiveHint` defaults to true and `openWorldHint` to true when omitted. Clients treat
  annotations as untrusted hints, so never rely on them for access control.
- Protocol errors are JSON-RPC errors; execution errors are results with `isError: true` and a message safe to show
  the model.
- Handles that carry state across calls are bound to the verified user; holding one is never authentication.

## Security

- Authorize every tool call per user and rate-limit per user, not only per address.
- Treat user-written content in a tool result as untrusted text for the model (prompt injection); sanitise outputs.
- Every server-side fetch of a URL a client supplied (a Client ID Metadata Document is one) must:
  - use https only;
  - resolve the host, check every resolved address (unwrapping IPv4-mapped IPv6) and connect only to globally
    routable unicast addresses, to the validated IP;
  - follow no redirect, or re-check each hop;
  - cap the response size and the time.
