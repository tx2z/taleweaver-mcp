// The Firestore handle from rules-unit-testing is created by its own firebase copy, which the linter cannot match.
/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment */
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing"
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore"
import { readFileSync } from "node:fs"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const sharedCollections = ["characters", "events", "map"]
const ownerOnlyCollections = ["recaps", "invites", "players"]
const serverOnlyCollections = ["puzzles", "characterClaims"]

let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-taleweaver",
    firestore: { rules: readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8") },
  })
})

afterAll(async () => {
  await env.clearFirestore()
  await env.cleanup()
})

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    await setDoc(doc(db, "campaigns/alice-camp"), { ownerUid: "alice", name: "Alice's" })
    await setDoc(doc(db, "campaigns/bob-camp"), { ownerUid: "bob", name: "Bob's" })
    for (const name of [...sharedCollections, ...ownerOnlyCollections, ...serverOnlyCollections]) {
      await setDoc(doc(db, `campaigns/alice-camp/${name}/x`), { value: 1 })
    }
    await setDoc(doc(db, "campaigns/alice-camp/players/player-1"), {
      inviteId: "hash",
      joinedAt: "2026-12-01T10:00:00.000Z",
    })
    await setDoc(doc(db, "campaigns/alice-camp/players/player-2"), {
      inviteId: "hash",
      joinedAt: "2026-12-01T10:00:00.000Z",
    })
    await setDoc(doc(db, "campaigns/bob-camp/characters/x"), { value: 1 })
    await setDoc(doc(db, "campaigns/bob-camp/players/player-3"), {
      inviteId: "hash",
      joinedAt: "2026-12-01T10:00:00.000Z",
    })
    await setDoc(doc(db, "oauth_tokens/hash"), { uid: "alice" })
    await setDoc(doc(db, "users/alice"), { name: "Alice" })
  })
})

const google = (uid: string): RulesTestContext =>
  env.authenticatedContext(uid, { firebase: { sign_in_provider: "google.com" } })

describe("the campaign owner signed in with Google", () => {
  it("reads their campaign and lists their campaigns", async () => {
    const db = google("alice").firestore()
    await assertSucceeds(getDoc(doc(db, "campaigns/alice-camp")))
    const owned = await assertSucceeds(getDocs(query(collection(db, "campaigns"), where("ownerUid", "==", "alice"))))
    expect(owned.docs.map((d) => d.id)).toEqual(["alice-camp"])
  })

  it.each([...sharedCollections, ...ownerOnlyCollections])("reads %s of their campaign", async (name) => {
    const db = google("alice").firestore()
    await assertSucceeds(getDoc(doc(db, `campaigns/alice-camp/${name}/x`)))
    await assertSucceeds(getDocs(collection(db, `campaigns/alice-camp/${name}`)))
  })

  it.each(serverOnlyCollections)("cannot read %s", async (name) => {
    await assertFails(getDoc(doc(google("alice").firestore(), `campaigns/alice-camp/${name}/x`)))
  })

  it("cannot read another owner's campaign or its subcollections", async () => {
    const db = google("alice").firestore()
    await assertFails(getDoc(doc(db, "campaigns/bob-camp")))
    await assertFails(getDocs(query(collection(db, "campaigns"), where("ownerUid", "==", "bob"))))
    await assertFails(getDocs(collection(db, "campaigns")))
  })

  it("cannot write anything", async () => {
    const db = google("alice").firestore()
    await assertFails(setDoc(doc(db, "campaigns/alice-camp"), { ownerUid: "alice", name: "Renamed" }))
    await assertFails(updateDoc(doc(db, "campaigns/alice-camp"), { name: "Renamed" }))
    await assertFails(deleteDoc(doc(db, "campaigns/alice-camp")))
    await assertFails(setDoc(doc(db, "campaigns/new-camp"), { ownerUid: "alice", name: "New" }))
    await assertFails(setDoc(doc(db, "campaigns/alice-camp/events/y"), { value: 2 }))
    await assertFails(deleteDoc(doc(db, "campaigns/alice-camp/characters/x")))
  })

  it("cannot read the oauth collections or other documents", async () => {
    const db = google("alice").firestore()
    await assertFails(getDoc(doc(db, "oauth_tokens/hash")))
    await assertFails(getDoc(doc(db, "users/alice")))
  })
})

const player = (uid: string): RulesTestContext =>
  env.authenticatedContext(uid, { firebase: { sign_in_provider: "anonymous" } })

describe("a player who joined the campaign", () => {
  it("reads the campaign document", async () => {
    await assertSucceeds(getDoc(doc(player("player-1").firestore(), "campaigns/alice-camp")))
  })

  it.each(sharedCollections)("reads %s of the campaign", async (name) => {
    const db = player("player-1").firestore()
    await assertSucceeds(getDoc(doc(db, `campaigns/alice-camp/${name}/x`)))
    await assertSucceeds(getDocs(collection(db, `campaigns/alice-camp/${name}`)))
  })

  it("reads their own membership but no other", async () => {
    const db = player("player-1").firestore()
    await assertSucceeds(getDoc(doc(db, "campaigns/alice-camp/players/player-1")))
    await assertFails(getDoc(doc(db, "campaigns/alice-camp/players/player-2")))
    await assertFails(getDocs(collection(db, "campaigns/alice-camp/players")))
  })

  it.each(["recaps", "puzzles", "invites"])("cannot read %s", async (name) => {
    const db = player("player-1").firestore()
    await assertFails(getDoc(doc(db, `campaigns/alice-camp/${name}/x`)))
    await assertFails(getDocs(collection(db, `campaigns/alice-camp/${name}`)))
  })

  it("cannot read another campaign they did not join", async () => {
    const db = player("player-1").firestore()
    await assertFails(getDoc(doc(db, "campaigns/bob-camp")))
    await assertFails(getDocs(collection(db, "campaigns/bob-camp/characters")))
    await assertFails(getDocs(collection(db, "campaigns")))
  })

  it("cannot read the oauth collections or other documents", async () => {
    const db = player("player-1").firestore()
    await assertFails(getDoc(doc(db, "oauth_tokens/hash")))
    await assertFails(getDoc(doc(db, "users/alice")))
  })

  it("cannot write anything, not even their own membership", async () => {
    const db = player("player-1").firestore()
    await assertFails(setDoc(doc(db, "campaigns/alice-camp/players/player-1"), { characterId: "x" }))
    await assertFails(updateDoc(doc(db, "campaigns/alice-camp/players/player-1"), { characterId: "x" }))
    await assertFails(deleteDoc(doc(db, "campaigns/alice-camp/players/player-1")))
    await assertFails(setDoc(doc(db, "campaigns/alice-camp/players/player-9"), { characterId: "x" }))
    await assertFails(updateDoc(doc(db, "campaigns/alice-camp"), { currentScene: "x" }))
    await assertFails(setDoc(doc(db, "campaigns/alice-camp/events/y"), { value: 2 }))
    await assertFails(deleteDoc(doc(db, "campaigns/alice-camp/characters/x")))
  })

  it("loses access when the membership is deleted", async () => {
    const db = player("player-1").firestore()
    await assertSucceeds(getDoc(doc(db, "campaigns/alice-camp/characters/x")))
    await env.withSecurityRulesDisabled(async (context) => {
      await deleteDoc(doc(context.firestore(), "campaigns/alice-camp/players/player-1"))
    })
    await assertFails(getDoc(doc(db, "campaigns/alice-camp")))
    await assertFails(getDoc(doc(db, "campaigns/alice-camp/characters/x")))
    await assertFails(getDocs(collection(db, "campaigns/alice-camp/events")))
  })

  it("is cut off on an open listener when the membership is deleted", async () => {
    const db = player("player-1").firestore()
    const errors: string[] = []
    let snapshots = 0
    const unsubscribe = onSnapshot(
      collection(db, "campaigns/alice-camp/events"),
      () => {
        snapshots += 1
      },
      (error) => {
        errors.push(error.code)
      },
    )
    await vi.waitFor(() => {
      expect(snapshots).toBe(1)
    })
    await env.withSecurityRulesDisabled(async (context) => {
      const admin = context.firestore()
      await deleteDoc(doc(admin, "campaigns/alice-camp/players/player-1"))
      await setDoc(doc(admin, "campaigns/alice-camp/events/after-revoke"), { value: 2 })
    })
    await vi.waitFor(
      () => {
        expect(errors.length + snapshots).toBeGreaterThan(1)
      },
      { timeout: 5000 },
    )
    unsubscribe()
    expect(errors).toEqual(["permission-denied"])
    expect(snapshots).toBe(1)
  })

  it("cannot read the map of a campaign they did not join, and cannot write the map of their own", async () => {
    await assertFails(getDoc(doc(player("player-3").firestore(), "campaigns/alice-camp/map/current")))
    await assertFails(setDoc(doc(player("player-1").firestore(), "campaigns/alice-camp/map/current"), { mapId: "x" }))
  })

  it("is not a player when signed in with Google instead of anonymously", async () => {
    const db = google("player-1").firestore()
    await assertFails(getDoc(doc(db, "campaigns/alice-camp")))
    await assertFails(getDoc(doc(db, "campaigns/alice-camp/characters/x")))
  })
})

describe("anyone else", () => {
  it("cannot read when unauthenticated", async () => {
    const db = env.unauthenticatedContext().firestore()
    await assertFails(getDoc(doc(db, "campaigns/alice-camp")))
    await assertFails(getDoc(doc(db, "campaigns/alice-camp/characters/x")))
  })

  it("cannot read as an anonymous user, even with the owner's uid", async () => {
    const db = env.authenticatedContext("alice", { firebase: { sign_in_provider: "anonymous" } }).firestore()
    await assertFails(getDoc(doc(db, "campaigns/alice-camp")))
    await assertFails(getDoc(doc(db, "campaigns/alice-camp/characters/x")))
  })

  it("cannot write", async () => {
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), "campaigns/x"), { ownerUid: "alice" }))
  })
})
