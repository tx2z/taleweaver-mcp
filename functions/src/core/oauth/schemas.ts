import { z } from "zod";

const grant = {
  uid: z.string().min(1).describe("Firebase uid of the user who signed in with Google."),
  clientId: z.string().min(1),
  scopes: z.array(z.string()),
  resource: z.url().describe("The protected resource (the MCP endpoint) the grant is valid for."),
  familyId: z
    .string()
    .min(1)
    .describe("Identifies every code and token descended from one authorization."),
  expiresAt: z.date(),
};

/** `oauth_tokens/{sha256(token)}`: an access token or a refresh token; a used refresh token stays as a tombstone. */
export const tokenDocSchema = z.object({
  ...grant,
  kind: z.enum(["access", "refresh"]),
  used: z.boolean(),
});
export type TokenDoc = z.infer<typeof tokenDocSchema>;

/** `oauth_codes/{sha256(code)}`: a single-use authorization code; a used code stays as a tombstone until it expires. */
export const codeDocSchema = z.object({
  ...grant,
  redirectUri: z.url(),
  codeChallenge: z.string().min(1).describe("PKCE S256 challenge of the authorization request."),
  used: z.boolean(),
});
export type CodeDoc = z.infer<typeof codeDocSchema>;

/** `oauth_pending/{sha256(pendingId)}`: an authorization request waiting for the user to sign in. */
export const pendingDocSchema = z.object({
  clientId: z.string().min(1),
  redirectUri: z.url(),
  codeChallenge: z.string().min(1),
  state: z.string().optional(),
  scopes: z.array(z.string()),
  resource: z.url(),
  nonceHash: z
    .string()
    .min(1)
    .describe("Hash of the secret held in the browser cookie that started the request."),
  expiresAt: z.date(),
});
export type PendingDoc = z.infer<typeof pendingDocSchema>;

/** The body the login page posts back once the user signed in. */
export const loginCallbackBodySchema = z.object({
  pendingId: z.string().min(1),
  idToken: z.string().min(1),
});
