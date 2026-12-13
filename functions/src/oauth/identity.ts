import type { Auth } from "firebase-admin/auth"
import { describeError } from "../errors.js"

/** The Firebase Auth operations the OAuth flow depends on. */
export interface Identity {
  /** Resolves a Firebase ID token to its user, or `null` when it is invalid, revoked or not a Google sign-in. */
  verifyIdToken(idToken: string): Promise<{ uid: string } | null>
  /** Whether the user still exists and is not disabled. */
  isActiveUser(uid: string): Promise<boolean>
}

const GOOGLE_PROVIDER = "google.com"
const USER_NOT_FOUND = "auth/user-not-found"

/** Firebase Auth identities: only Google sign-ins are accepted (never anonymous or another provider). */
export function googleIdentity(auth: Auth): Identity {
  return {
    async verifyIdToken(idToken) {
      try {
        const decoded = await auth.verifyIdToken(idToken, true)
        return decoded.firebase.sign_in_provider === GOOGLE_PROVIDER ? { uid: decoded.uid } : null
      } catch (error) {
        console.error(`ID token verification failed: ${describeError(error)}`)
        return null
      }
    },
    async isActiveUser(uid) {
      try {
        return !(await auth.getUser(uid)).disabled
      } catch (error) {
        if (error instanceof Error && "code" in error && error.code === USER_NOT_FOUND) {
          return false
        }
        throw error
      }
    },
  }
}
