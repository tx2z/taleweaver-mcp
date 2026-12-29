import {
  campaignSchema,
  characterDocSchema,
  eventSchema,
  inviteCreatedSchema,
  inviteSchema,
  joinedSchema,
  mapDocSchema,
  playerSchema,
  recapSchema,
  toCharacterRecord,
  type CampaignRecord,
  type CharacterRecord,
  type EventRecord,
  type InviteCreated,
  type InviteDoc,
  type MapDoc,
  type PlayerDoc,
  type ReadingPace,
  type RecapDoc,
} from "@taleweaver/core";
import { initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  connectAuthEmulator,
  getAuth,
  onAuthStateChanged,
  signInAnonymously as firebaseSignInAnonymously,
  signInWithPopup,
  signOut as firebaseSignOut,
} from "firebase/auth";
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  where,
  type DocumentReference,
  type Query,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { z } from "zod";

/**
 * The only module that talks to Firebase: the rest of the web uses these functions, and tests replace the module.
 * Documents are validated with the zod schemas of `@taleweaver/core`, the ones the functions write with.
 */

export type {
  CampaignRecord,
  CharacterRecord,
  EventRecord,
  InviteCreated,
  MapDoc,
  PlayerDoc,
  RecapDoc,
};

/** A signed-in user: the owner signs in with Google, a player is anonymous. */
export interface User {
  uid: string;
  displayName: string | null;
  anonymous: boolean;
}

export type InviteRecord = InviteDoc & { id: string };

export type Unsubscribe = () => void;

const envSchema = z.object({
  VITE_FIREBASE_API_KEY: z.string().min(1),
  VITE_FIREBASE_AUTH_DOMAIN: z.string().min(1),
  VITE_FIREBASE_PROJECT_ID: z.string().min(1),
  /** Base URL of the Auth emulator; set only in local development. */
  VITE_AUTH_EMULATOR_URL: z.url().optional(),
  /** `host:port` of the Firestore emulator; set only in local development. */
  VITE_FIRESTORE_EMULATOR: z
    .string()
    .regex(/^[^:]+:\d+$/)
    .optional(),
});
const env = envSchema.parse(import.meta.env);

const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
});
const auth = getAuth(app);
const firestore = getFirestore(app);

if (env.VITE_AUTH_EMULATOR_URL !== undefined) {
  connectAuthEmulator(auth, env.VITE_AUTH_EMULATOR_URL, { disableWarnings: true });
}
if (env.VITE_FIRESTORE_EMULATOR !== undefined) {
  const [host = "", port = ""] = env.VITE_FIRESTORE_EMULATOR.split(":");
  connectFirestoreEmulator(firestore, host, Number(port));
}

/** Calls `onChange` with the signed-in user, or `null` when signed out, now and on every change. */
export function watchUser(
  onChange: (user: User | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onAuthStateChanged(
    auth,
    (user) => {
      onChange(
        user ? { uid: user.uid, displayName: user.displayName, anonymous: user.isAnonymous } : null,
      );
    },
    onError,
  );
}

let anonymousSignIn: Promise<void> | undefined;

/** Signs in as an anonymous player; calls made while a sign-in is pending share it, so one session is created. */
export function signInAnonymously(): Promise<void> {
  anonymousSignIn ??= firebaseSignInAnonymously(auth)
    .then(() => undefined)
    .finally(() => {
      anonymousSignIn = undefined;
    });
  return anonymousSignIn;
}

export async function signInWithGoogle(): Promise<void> {
  await signInWithPopup(auth, new GoogleAuthProvider());
}

export function signOut(): Promise<void> {
  return firebaseSignOut(auth);
}

/** Validates each document with `schema` and builds a record from it; invalid documents are skipped with a warning. */
function parseDocs<T, R>(
  docs: readonly QueryDocumentSnapshot[],
  schema: z.ZodType<T>,
  build: (id: string, data: T) => R,
): R[] {
  return docs.flatMap((snapshot) => {
    const parsed = schema.safeParse(snapshot.data());
    if (parsed.success) return [build(snapshot.id, parsed.data)];
    console.warn(`Skipping invalid document ${snapshot.ref.path}: ${parsed.error.message}`);
    return [];
  });
}

const campaignsOf = (docs: readonly QueryDocumentSnapshot[]): CampaignRecord[] =>
  parseDocs(docs, campaignSchema, (id, data) => ({ id, ...data }));

const charactersOf = (docs: readonly QueryDocumentSnapshot[]): CharacterRecord[] =>
  parseDocs(docs, characterDocSchema, toCharacterRecord);

const eventsOf = (docs: readonly QueryDocumentSnapshot[]): EventRecord[] =>
  parseDocs(docs, eventSchema, (id, data) => ({ id, ...data }));

/** Live result of `source` turned into records by `toRecords`; errors go to `onError`. */
function watchQuery<R>(
  source: Query,
  toRecords: (docs: readonly QueryDocumentSnapshot[]) => R[],
  onData: (records: R[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    source,
    (snapshot) => {
      onData(toRecords(snapshot.docs));
    },
    onError,
  );
}

/** Live list of the campaigns owned by `ownerUid`, newest first. */
export function watchOwnerCampaigns(
  ownerUid: string,
  onData: (campaigns: CampaignRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return watchQuery(
    query(collection(firestore, "campaigns"), where("ownerUid", "==", ownerUid)),
    campaignsOf,
    (campaigns) => {
      onData(campaigns.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    },
    onError,
  );
}

/** Live document at `ref`: `onData` receives `undefined` when it does not exist; an unreadable or invalid one is an error. */
function watchDoc<T, R>(
  ref: DocumentReference,
  schema: z.ZodType<T>,
  build: (id: string, data: T) => R,
  onData: (record: R | undefined) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    ref,
    (snapshot) => {
      const parsed = snapshot.exists() ? schema.safeParse(snapshot.data()) : undefined;
      if (parsed === undefined) onData(undefined);
      else if (parsed.success) onData(build(snapshot.id, parsed.data));
      else onError(parsed.error);
    },
    onError,
  );
}

/**
 * Live campaign document. `onData` receives `undefined` when it does not exist; Firestore rules deny reading a
 * campaign the user neither owns nor has joined, which arrives as an error, as does an invalid document.
 */
export function watchCampaign(
  campaignId: string,
  onData: (campaign: CampaignRecord | undefined) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return watchDoc(
    doc(firestore, "campaigns", campaignId),
    campaignSchema,
    (id, data) => ({ id, ...data }),
    onData,
    onError,
  );
}

/** Live characters of a campaign, oldest first. */
export function watchCharacters(
  campaignId: string,
  onData: (characters: CharacterRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return watchQuery(
    query(collection(firestore, "campaigns", campaignId, "characters"), orderBy("createdAt")),
    charactersOf,
    onData,
    onError,
  );
}

const eventsOfCampaign = (campaignId: string) =>
  collection(firestore, "campaigns", campaignId, "events");

/** Live latest `count` events of a campaign, newest first. */
export function watchEvents(
  campaignId: string,
  count: number,
  onData: (events: EventRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return watchQuery(
    query(eventsOfCampaign(campaignId), orderBy("createdAt", "desc"), limit(count)),
    eventsOf,
    onData,
    onError,
  );
}

/** The `count` events recorded before the event `afterEventId`, newest first; one read, not live. */
export async function loadOlderEvents(
  campaignId: string,
  afterEventId: string,
  count: number,
): Promise<EventRecord[]> {
  const cursor = await getDoc(doc(eventsOfCampaign(campaignId), afterEventId));
  const page = await getDocs(
    query(
      eventsOfCampaign(campaignId),
      orderBy("createdAt", "desc"),
      startAfter(cursor),
      limit(count),
    ),
  );
  return eventsOf(page.docs);
}

/** The owner's live recap number `n` (the campaign's `recapCount` is the current one); `undefined` when it is missing. */
export function watchRecap(
  campaignId: string,
  n: number,
  onData: (recap: RecapDoc | undefined) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return watchDoc(
    doc(firestore, "campaigns", campaignId, "recaps", String(n)),
    recapSchema,
    (_id, data) => data,
    onData,
    onError,
  );
}

/** The live map in play (`map/current`); `undefined` until a map is loaded. */
export function watchMap(
  campaignId: string,
  onData: (map: MapDoc | undefined) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return watchDoc(
    doc(firestore, "campaigns", campaignId, "map", "current"),
    mapDocSchema,
    (_id, data) => data,
    onData,
    onError,
  );
}

/** The owner's live invites of a campaign: none, or the current one. */
export function watchInvites(
  campaignId: string,
  onData: (invites: InviteRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return watchQuery(
    query(collection(firestore, "campaigns", campaignId, "invites")),
    (docs) => parseDocs(docs, inviteSchema, (id, data) => ({ id, ...data })),
    onData,
    onError,
  );
}

/** The owner's live number of players who joined the campaign. */
export function watchMemberCount(
  campaignId: string,
  onData: (count: number) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    collection(firestore, "campaigns", campaignId, "players"),
    (snapshot) => {
      onData(snapshot.size);
    },
    onError,
  );
}

/** The live membership of the player `uid`; `undefined` when they have not joined or their access was revoked. */
export function watchMembership(
  campaignId: string,
  uid: string,
  onData: (membership: PlayerDoc | undefined) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return watchDoc(
    doc(firestore, "campaigns", campaignId, "players", uid),
    playerSchema,
    (_id, data) => data,
    onData,
    onError,
  );
}

async function callApi(
  method: "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<Response> {
  const idToken = await auth.currentUser?.getIdToken();
  if (idToken === undefined) throw new Error("Not signed in.");
  return fetch(path, {
    method,
    headers: {
      authorization: `Bearer ${idToken}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? null : JSON.stringify(body),
  });
}

const apiError = (response: Response): Error =>
  new Error(`The server answered ${String(response.status)}.`);

/** Creates the campaign's invite, replacing the previous one; the token is only returned here. */
export async function createInvite(campaignId: string): Promise<InviteCreated> {
  const response = await callApi("POST", `/api/campaigns/${encodeURIComponent(campaignId)}/invite`);
  if (!response.ok) throw apiError(response);
  return inviteCreatedSchema.parse(await response.json());
}

/** Deletes the campaign's invite; the players who joined lose access. */
export async function revokeInvite(campaignId: string): Promise<void> {
  const response = await callApi(
    "DELETE",
    `/api/campaigns/${encodeURIComponent(campaignId)}/invite`,
  );
  if (!response.ok) throw apiError(response);
}

/** Stores how fast the shared screens show the game. */
export async function setReadingPace(campaignId: string, pace: ReadingPace): Promise<void> {
  const response = await callApi(
    "PUT",
    `/api/campaigns/${encodeURIComponent(campaignId)}/reading-pace`,
    { pace },
  );
  if (!response.ok) throw apiError(response);
}

/** Joins the campaign of the invite `token`; `undefined` when the invite is not valid or has expired. */
export async function joinCampaign(token: string): Promise<string | undefined> {
  const response = await callApi("POST", "/api/join", { token });
  if (response.status === 404) return undefined;
  if (!response.ok) throw apiError(response);
  return joinedSchema.parse(await response.json()).campaignId;
}

/** Picks the player's character; `false` when another player already has it. */
export async function chooseCharacter(campaignId: string, characterId: string): Promise<boolean> {
  const response = await callApi(
    "POST",
    `/api/campaigns/${encodeURIComponent(campaignId)}/character`,
    { characterId },
  );
  if (response.status === 409) return false;
  if (!response.ok) throw apiError(response);
  return true;
}
