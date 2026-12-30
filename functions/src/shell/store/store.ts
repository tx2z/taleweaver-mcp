import {
  campaignSchema,
  characterDocSchema,
  eventSchema,
  initialPuzzleState,
  inviteSchema,
  mapDocSchema,
  playerSchema,
  puzzleStateSchema,
  recapSchema,
  toCharacterRecord,
  type Campaign,
  type CampaignRecord,
  type CharacterRecord,
  type CharacterSheet,
  type EventData,
  type InviteDoc,
  type MapDoc,
  type PuzzleState,
  type ReadingPace,
  type RecapDoc,
} from "@taleweaver/core";
import type { CollectionReference, Firestore } from "firebase-admin/firestore";
import { z } from "zod";
import { converter } from "./converter.js";

export interface RecapInput {
  summary: string;
  openThreads: string[];
  currentScene: string;
}

/** The outcome of a puzzle read-modify-write: a value for the caller and, when the state changed, the write. */
export interface PuzzleDecision<T> {
  value: T;
  write?: { next: PuzzleState; event: EventData };
}

const ALREADY_EXISTS = 6;

function isAlreadyExists(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && "code" in error && error.code === ALREADY_EXISTS
  );
}

/** The most players that can join one campaign. */
export const MAX_PLAYERS = 12;

/** The outcome of joining with an invite. */
export type JoinResult = "joined" | "invalid" | "full";

/** Documents deleted per batch when a collection is emptied. */
const DELETE_PAGE = 100;

/** The outcome of a player picking a character. */
export type ChooseCharacterResult = "ok" | "not_a_member" | "unknown_character" | "taken";

/** Case-insensitive key of a character name; the prefix keeps it a valid document id. */
const nameKey = (name: string): string => `n-${encodeURIComponent(name.trim().toLowerCase())}`;

/** The outcome of a read-modify-write: the new state, the event that records it and a value for the caller. */
export interface Update<S, T> {
  next: S;
  event: EventData;
  value: T;
}

/**
 * Every read and write of game state. Documents are validated by zod converters. The owner's access to a
 * campaign goes through the owner check; a player's goes through the invite or the membership.
 */
export class Store {
  private readonly firestore: Firestore;

  constructor(firestore: Firestore) {
    this.firestore = firestore;
  }

  private get campaigns(): CollectionReference<Campaign> {
    return this.firestore.collection("campaigns").withConverter(converter(campaignSchema));
  }

  private characters(campaignId: string) {
    return this.campaigns
      .doc(campaignId)
      .collection("characters")
      .withConverter(converter(characterDocSchema));
  }

  private characterNames(campaignId: string) {
    return this.campaigns
      .doc(campaignId)
      .collection("characterNames")
      .withConverter(converter(z.object({ characterId: z.string().min(1) })));
  }

  private characterClaims(campaignId: string) {
    return this.campaigns
      .doc(campaignId)
      .collection("characterClaims")
      .withConverter(converter(z.object({ uid: z.string().min(1) })));
  }

  private events(campaignId: string) {
    return this.campaigns
      .doc(campaignId)
      .collection("events")
      .withConverter(converter(eventSchema));
  }

  private puzzles(campaignId: string) {
    return this.campaigns
      .doc(campaignId)
      .collection("puzzles")
      .withConverter(converter(puzzleStateSchema));
  }

  private recaps(campaignId: string) {
    return this.campaigns
      .doc(campaignId)
      .collection("recaps")
      .withConverter(converter(recapSchema));
  }

  private mapDoc(campaignId: string) {
    return this.campaigns
      .doc(campaignId)
      .collection("map")
      .withConverter(converter(mapDocSchema))
      .doc("current");
  }

  private invites(campaignId: string) {
    return this.campaigns
      .doc(campaignId)
      .collection("invites")
      .withConverter(converter(inviteSchema));
  }

  private players(campaignId: string) {
    return this.campaigns
      .doc(campaignId)
      .collection("players")
      .withConverter(converter(playerSchema));
  }

  async listCampaigns(ownerUid: string): Promise<CampaignRecord[]> {
    const snapshot = await this.campaigns.where("ownerUid", "==", ownerUid).get();
    return snapshot.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  /** The campaign when it exists and belongs to `ownerUid`; another user's campaign is indistinguishable from none. */
  async getCampaign(ownerUid: string, campaignId: string): Promise<CampaignRecord | undefined> {
    if (campaignId.includes("/")) {
      return undefined;
    }
    const snapshot = await this.campaigns.doc(campaignId).get();
    const data = snapshot.data();
    return data?.ownerUid === ownerUid ? { id: snapshot.id, ...data } : undefined;
  }

  /** Sets the campaign's `tutorial` flag. */
  async setTutorial(campaignId: string, tutorial: boolean): Promise<void> {
    await this.campaigns.doc(campaignId).update({ tutorial });
  }

  async setReadingPace(campaignId: string, readingPace: ReadingPace): Promise<void> {
    await this.campaigns.doc(campaignId).update({ readingPace });
  }

  /** Stores the campaign and its `campaign` event in one batch. */
  async createCampaign(data: Campaign): Promise<CampaignRecord> {
    const ref = this.campaigns.doc();
    const batch = this.firestore.batch();
    batch.create(ref, data);
    batch.create(this.events(ref.id).doc(), {
      type: "campaign",
      createdAt: data.createdAt,
      payload: { packId: data.packId, name: data.name, language: data.language },
    });
    await batch.commit();
    return { id: ref.id, ...data };
  }

  async listCharacters(campaignId: string): Promise<CharacterRecord[]> {
    const snapshot = await this.characters(campaignId).orderBy("createdAt").get();
    return snapshot.docs.map((doc) => toCharacterRecord(doc.id, doc.data()));
  }

  /**
   * Stores the character, its event and a name key in one batch. The name key document makes the name unique within
   * the campaign, case-insensitively; `undefined` means another character already has the name.
   */
  async addCharacter(
    campaignId: string,
    sheet: CharacterSheet,
    event: (characterId: string) => EventData,
    createdAt: string,
  ): Promise<CharacterRecord | undefined> {
    const ref = this.characters(campaignId).doc();
    const batch = this.firestore.batch();
    batch.create(this.characterNames(campaignId).doc(nameKey(sheet.name)), { characterId: ref.id });
    batch.create(ref, { ...sheet, createdAt });
    batch.create(this.events(campaignId).doc(), event(ref.id));
    try {
      await batch.commit();
    } catch (error) {
      if (isAlreadyExists(error)) {
        return undefined;
      }
      throw error;
    }
    return { id: ref.id, createdAt, sheet };
  }

  /** Reads the character, applies `update` and writes the new sheet and the event in one transaction. */
  async updateCharacter<T>(
    campaignId: string,
    characterId: string,
    update: (sheet: CharacterSheet) => Update<CharacterSheet, T>,
  ): Promise<{ record: CharacterRecord; value: T }> {
    const ref = this.characters(campaignId).doc(characterId);
    return this.firestore.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      const stored = snapshot.data();
      if (stored === undefined) {
        throw new Error(`Character ${characterId} disappeared during the update.`);
      }
      const { sheet } = toCharacterRecord(characterId, stored);
      const { next, event, value } = update(sheet);
      transaction.set(ref, { ...next, createdAt: stored.createdAt });
      transaction.create(this.events(campaignId).doc(), event);
      return { record: { id: characterId, createdAt: stored.createdAt, sheet: next }, value };
    });
  }

  async getPuzzleState(campaignId: string, puzzleId: string): Promise<PuzzleState> {
    const snapshot = await this.puzzles(campaignId).doc(puzzleId).get();
    return snapshot.data() ?? initialPuzzleState;
  }

  /** The stored state of every puzzle the campaign has touched, by puzzle id. */
  async listPuzzleStates(campaignId: string): Promise<Map<string, PuzzleState>> {
    const snapshot = await this.puzzles(campaignId).get();
    return new Map(snapshot.docs.map((doc) => [doc.id, doc.data()]));
  }

  /** Reads the puzzle state (a fresh one when none is stored), lets `decide` act on it and writes what it asks for atomically. */
  async updatePuzzleState<T>(
    campaignId: string,
    puzzleId: string,
    decide: (state: PuzzleState) => PuzzleDecision<T>,
  ): Promise<T> {
    const ref = this.puzzles(campaignId).doc(puzzleId);
    return this.firestore.runTransaction(async (transaction) => {
      const { value, write } = decide((await transaction.get(ref)).data() ?? initialPuzzleState);
      if (write !== undefined) {
        transaction.set(ref, write.next);
        transaction.create(this.events(campaignId).doc(), write.event);
      }
      return value;
    });
  }

  async getMap(campaignId: string): Promise<MapDoc | undefined> {
    return (await this.mapDoc(campaignId).get()).data();
  }

  /** Reads the map state (`undefined` before the first load), lets `update` change it and writes the new state and its events atomically. */
  async updateMap<T>(
    campaignId: string,
    update: (current: MapDoc | undefined) => { next: MapDoc; events: EventData[]; value: T },
  ): Promise<T> {
    const ref = this.mapDoc(campaignId);
    return this.firestore.runTransaction(async (transaction) => {
      const { next, events, value } = update((await transaction.get(ref)).data());
      transaction.set(ref, next);
      for (const event of events) {
        transaction.create(this.events(campaignId).doc(), event);
      }
      return value;
    });
  }

  async addEvent(campaignId: string, event: EventData): Promise<void> {
    await this.events(campaignId).add(event);
  }

  /** The latest saved recap (`recaps/{recapCount}`), or `undefined` before the first `save_recap`. */
  async getLatestRecap(campaign: CampaignRecord): Promise<RecapDoc | undefined> {
    return campaign.recapCount === 0
      ? undefined
      : (await this.recaps(campaign.id).doc(String(campaign.recapCount)).get()).data();
  }

  /**
   * Stores the recap as `recaps/{n}`, moves the campaign's scene and recap count forward and logs the event; returns
   * `n`. The campaign document is rewritten whole, so it holds only the public fields.
   */
  async saveRecap(campaignId: string, input: RecapInput, createdAt: string): Promise<number> {
    const ref = this.campaigns.doc(campaignId);
    return this.firestore.runTransaction(async (transaction) => {
      const campaign = (await transaction.get(ref)).data();
      if (campaign === undefined) {
        throw new Error(`Campaign ${campaignId} disappeared during the update.`);
      }
      const n = campaign.recapCount + 1;
      transaction.set(ref, { ...campaign, currentScene: input.currentScene, recapCount: n });
      transaction.create(this.recaps(campaignId).doc(String(n)), { n, ...input, createdAt });
      transaction.create(this.events(campaignId).doc(), {
        type: "recap",
        createdAt,
        payload: { n },
      });
      return n;
    });
  }

  /**
   * Makes `invite` the campaign's only invite, stored under the hash of its token; any previous invite is deleted.
   * The campaign document is rewritten through its converter, so it holds only the public fields from here on.
   */
  async replaceInvite(campaignId: string, tokenHash: string, invite: InviteDoc): Promise<void> {
    const campaignRef = this.campaigns.doc(campaignId);
    const invites = this.invites(campaignId);
    await this.firestore.runTransaction(async (transaction) => {
      const campaign = (await transaction.get(campaignRef)).data();
      if (campaign === undefined) {
        throw new Error(`Campaign ${campaignId} disappeared during the update.`);
      }
      const existing = await transaction.get(invites);
      for (const doc of existing.docs) {
        transaction.delete(doc.ref);
      }
      transaction.set(campaignRef, campaign);
      transaction.create(invites.doc(tokenHash), invite);
    });
  }

  /** Deletes the campaign's invite, then every player membership and character claim: the players lose access. */
  async revokeInvite(campaignId: string): Promise<void> {
    await this.firestore.runTransaction(async (transaction) => {
      for (const doc of (await transaction.get(this.invites(campaignId))).docs) {
        transaction.delete(doc.ref);
      }
    });
    await this.deleteAll(this.players(campaignId));
    await this.deleteAll(this.characterClaims(campaignId));
  }

  /** Deletes every document of the collection, one page of batched deletes at a time. */
  private async deleteAll(collection: CollectionReference): Promise<void> {
    for (;;) {
      const page = await collection.limit(DELETE_PAGE).get();
      if (page.empty) {
        return;
      }
      const batch = this.firestore.batch();
      for (const doc of page.docs) {
        batch.delete(doc.ref);
      }
      await batch.commit();
    }
  }

  /**
   * Adds `uid` as a player when the invite exists and has not expired at `now`; joining again keeps the existing
   * membership. A new player is refused once the campaign has `MAX_PLAYERS`.
   */
  async joinWithInvite(
    campaignId: string,
    tokenHash: string,
    uid: string,
    now: string,
  ): Promise<JoinResult> {
    return this.firestore.runTransaction(async (transaction) => {
      const invite = (await transaction.get(this.invites(campaignId).doc(tokenHash))).data();
      if (invite === undefined || Date.parse(invite.expiresAt) <= Date.parse(now)) {
        return "invalid";
      }
      const ref = this.players(campaignId).doc(uid);
      if ((await transaction.get(ref)).exists) {
        return "joined";
      }
      if ((await transaction.get(this.players(campaignId))).size >= MAX_PLAYERS) {
        return "full";
      }
      transaction.create(ref, { joinedAt: now });
      return "joined";
    });
  }

  /**
   * Gives the player the character unless another player has it, through the claim document of the character;
   * picking a new one deletes the claim of the previous one.
   */
  async chooseCharacter(
    campaignId: string,
    uid: string,
    characterId: string,
  ): Promise<ChooseCharacterResult> {
    return this.firestore.runTransaction(async (transaction) => {
      const playerRef = this.players(campaignId).doc(uid);
      const player = (await transaction.get(playerRef)).data();
      if (player === undefined) {
        return "not_a_member";
      }
      const claims = this.characterClaims(campaignId);
      const [character, claim] = await Promise.all([
        transaction.get(this.characters(campaignId).doc(characterId)),
        transaction.get(claims.doc(characterId)),
      ]);
      if (!character.exists) {
        return "unknown_character";
      }
      if (claim.exists && claim.data()?.uid !== uid) {
        return "taken";
      }
      if (player.characterId !== undefined && player.characterId !== characterId) {
        transaction.delete(claims.doc(player.characterId));
      }
      transaction.set(claims.doc(characterId), { uid });
      transaction.set(playerRef, { ...player, characterId });
      return "ok";
    });
  }
}
