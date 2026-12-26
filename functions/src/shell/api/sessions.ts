import type { Auth } from "firebase-admin/auth";
import { GOOGLE_PROVIDER } from "../oauth/identity.js";

/** `owner` signed in with Google; `player` is an anonymous session. */
export type SessionKind = "owner" | "player";

export interface Session {
  uid: string;
  kind: SessionKind;
}

/** Resolves the Firebase ID token of an `/api` request. */
export interface SessionVerifier {
  /** The session of a valid, non-revoked ID token of a Google or anonymous user, otherwise `null`. */
  verify(idToken: string): Promise<Session | null>;
}

const ANONYMOUS_PROVIDER = "anonymous";

export function firebaseSessions(auth: Auth): SessionVerifier {
  return {
    async verify(idToken) {
      try {
        const decoded = await auth.verifyIdToken(idToken, true);
        switch (decoded.firebase.sign_in_provider) {
          case GOOGLE_PROVIDER:
            return { uid: decoded.uid, kind: "owner" };
          case ANONYMOUS_PROVIDER:
            return { uid: decoded.uid, kind: "player" };
          default:
            return null;
        }
      } catch (error) {
        const code: unknown = error instanceof Error && "code" in error ? error.code : undefined;
        console.warn(
          `ID token verification failed [code ${typeof code === "string" ? code : "unknown"}]`,
        );
        return null;
      }
    },
  };
}
