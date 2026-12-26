import { createHash, randomBytes } from "node:crypto";

const SECRET_BYTES = 32;

/** A new unguessable URL-safe secret (access token, refresh token, authorization code, pending id, nonce). */
export const newSecret = (): string => randomBytes(SECRET_BYTES).toString("base64url");

/** SHA-256 hex digest: the only form of a secret that is stored, and the id of its Firestore document. */
export const hashSecret = (secret: string): string =>
  createHash("sha256").update(secret).digest("hex");
