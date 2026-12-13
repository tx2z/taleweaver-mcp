// The Firestore handle from rules-unit-testing is created by its own firebase copy, which the linter cannot match.
/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment */
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing"
import { collection, doc, getDoc, getDocs, query, setDoc, where, deleteDoc, updateDoc } from "firebase/firestore"
import { readFileSync } from "node:fs"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

const readableCollections = ["characters", "events"]
const hiddenCollections = ["recaps", "puzzles", "invites", "players"]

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
    for (const name of [...readableCollections, ...hiddenCollections]) {
      await setDoc(doc(db, `campaigns/alice-camp/${name}/x`), { value: 1 })
    }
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

  it.each(readableCollections)("reads %s of their campaign", async (name) => {
    const db = google("alice").firestore()
    await assertSucceeds(getDoc(doc(db, `campaigns/alice-camp/${name}/x`)))
    await assertSucceeds(getDocs(collection(db, `campaigns/alice-camp/${name}`)))
  })

  it.each(hiddenCollections)("cannot read %s", async (name) => {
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
