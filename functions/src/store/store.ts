import { initialPuzzleState, puzzleStateSchema, type CharacterSheet, type PuzzleState } from "@taleweaver/core"
import type { CollectionReference, Firestore } from "firebase-admin/firestore"
import { z } from "zod"
import { converter } from "./converter.js"
import {
  campaignSchema,
  characterDocSchema,
  eventSchema,
  recapSchema,
  type Campaign,
  type EventData,
} from "./schemas.js"

export interface CampaignRecord extends Campaign {
  id: string
}

export interface CharacterRecord {
  id: string
  createdAt: string
  sheet: CharacterSheet
}

export interface RecapInput {
  summary: string
  openThreads: string[]
  currentScene: string
}

/** The outcome of a puzzle read-modify-write: a value for the caller and, when the state changed, the write. */
export interface PuzzleDecision<T> {
  value: T
  write?: { next: PuzzleState; event: EventData }
}

const ALREADY_EXISTS = 6

function isAlreadyExists(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === ALREADY_EXISTS
}

/** Case-insensitive key of a character name; the prefix keeps it a valid document id. */
const nameKey = (name: string): string => `n-${encodeURIComponent(name.trim().toLowerCase())}`

/** The outcome of a read-modify-write: the new state, the event that records it and a value for the caller. */
export interface Update<S, T> {
  next: S
  event: EventData
  value: T
}

/**
 * Every read and write of game state. Documents are validated by zod converters, and campaign access always
 * goes through the owner check.
 */
export class Store {
  constructor(private readonly firestore: Firestore) {}

  private get campaigns(): CollectionReference<Campaign> {
    return this.firestore.collection("campaigns").withConverter(converter(campaignSchema))
  }

  private characters(campaignId: string) {
    return this.campaigns.doc(campaignId).collection("characters").withConverter(converter(characterDocSchema))
  }

  private characterNames(campaignId: string) {
    return this.campaigns
      .doc(campaignId)
      .collection("characterNames")
      .withConverter(converter(z.object({ characterId: z.string().min(1) })))
  }

  private events(campaignId: string) {
    return this.campaigns.doc(campaignId).collection("events").withConverter(converter(eventSchema))
  }

  private puzzles(campaignId: string) {
    return this.campaigns.doc(campaignId).collection("puzzles").withConverter(converter(puzzleStateSchema))
  }

  private recaps(campaignId: string) {
    return this.campaigns.doc(campaignId).collection("recaps").withConverter(converter(recapSchema))
  }

  async listCampaigns(ownerUid: string): Promise<CampaignRecord[]> {
    const snapshot = await this.campaigns.where("ownerUid", "==", ownerUid).get()
    return snapshot.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  /** The campaign when it exists and belongs to `ownerUid`; another user's campaign is indistinguishable from none. */
  async getCampaign(ownerUid: string, campaignId: string): Promise<CampaignRecord | undefined> {
    if (campaignId.includes("/")) {
      return undefined
    }
    const snapshot = await this.campaigns.doc(campaignId).get()
    const data = snapshot.data()
    return data?.ownerUid === ownerUid ? { id: snapshot.id, ...data } : undefined
  }

  /** Stores the campaign and its `campaign` event in one batch. */
  async createCampaign(data: Campaign): Promise<CampaignRecord> {
    const ref = this.campaigns.doc()
    const batch = this.firestore.batch()
    batch.create(ref, data)
    batch.create(this.events(ref.id).doc(), {
      type: "campaign",
      createdAt: data.createdAt,
      payload: { packId: data.packId, name: data.name, language: data.language },
    })
    await batch.commit()
    return { id: ref.id, ...data }
  }

  async listCharacters(campaignId: string): Promise<CharacterRecord[]> {
    const snapshot = await this.characters(campaignId).orderBy("createdAt").get()
    return snapshot.docs.map((doc) => toCharacterRecord(doc.id, doc.data()))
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
    const ref = this.characters(campaignId).doc()
    const batch = this.firestore.batch()
    batch.create(this.characterNames(campaignId).doc(nameKey(sheet.name)), { characterId: ref.id })
    batch.create(ref, { ...sheet, createdAt })
    batch.create(this.events(campaignId).doc(), event(ref.id))
    try {
      await batch.commit()
    } catch (error) {
      if (isAlreadyExists(error)) {
        return undefined
      }
      throw error
    }
    return { id: ref.id, createdAt, sheet }
  }

  /** Reads the character, applies `update` and writes the new sheet and the event in one transaction. */
  async updateCharacter<T>(
    campaignId: string,
    characterId: string,
    update: (sheet: CharacterSheet) => Update<CharacterSheet, T>,
  ): Promise<{ record: CharacterRecord; value: T }> {
    const ref = this.characters(campaignId).doc(characterId)
    return this.firestore.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref)
      const stored = snapshot.data()
      if (stored === undefined) {
        throw new Error(`Character ${characterId} disappeared during the update.`)
      }
      const { sheet } = toCharacterRecord(characterId, stored)
      const { next, event, value } = update(sheet)
      transaction.set(ref, { ...next, createdAt: stored.createdAt })
      transaction.create(this.events(campaignId).doc(), event)
      return { record: { id: characterId, createdAt: stored.createdAt, sheet: next }, value }
    })
  }

  async getPuzzleState(campaignId: string, puzzleId: string): Promise<PuzzleState> {
    const snapshot = await this.puzzles(campaignId).doc(puzzleId).get()
    return snapshot.data() ?? initialPuzzleState
  }

  /** The stored state of every puzzle the campaign has touched, by puzzle id. */
  async listPuzzleStates(campaignId: string): Promise<Map<string, PuzzleState>> {
    const snapshot = await this.puzzles(campaignId).get()
    return new Map(snapshot.docs.map((doc) => [doc.id, doc.data()]))
  }

  /** Reads the puzzle state (a fresh one when none is stored), lets `decide` act on it and writes what it asks for atomically. */
  async updatePuzzleState<T>(
    campaignId: string,
    puzzleId: string,
    decide: (state: PuzzleState) => PuzzleDecision<T>,
  ): Promise<T> {
    const ref = this.puzzles(campaignId).doc(puzzleId)
    return this.firestore.runTransaction(async (transaction) => {
      const { value, write } = decide((await transaction.get(ref)).data() ?? initialPuzzleState)
      if (write !== undefined) {
        transaction.set(ref, write.next)
        transaction.create(this.events(campaignId).doc(), write.event)
      }
      return value
    })
  }

  async addEvent(campaignId: string, event: EventData): Promise<void> {
    await this.events(campaignId).add(event)
  }

  /** Stores the recap as `recaps/{n}`, makes it the campaign's current recap and logs the event; returns `n`. */
  async saveRecap(campaignId: string, input: RecapInput, createdAt: string): Promise<number> {
    const ref = this.campaigns.doc(campaignId)
    return this.firestore.runTransaction(async (transaction) => {
      const campaign = (await transaction.get(ref)).data()
      if (campaign === undefined) {
        throw new Error(`Campaign ${campaignId} disappeared during the update.`)
      }
      const n = campaign.recapCount + 1
      transaction.set(ref, {
        ...campaign,
        recap: input.summary,
        openThreads: input.openThreads,
        currentScene: input.currentScene,
        recapCount: n,
      })
      transaction.create(this.recaps(campaignId).doc(String(n)), { n, ...input, createdAt })
      transaction.create(this.events(campaignId).doc(), { type: "recap", createdAt, payload: { n } })
      return n
    })
  }
}

function toCharacterRecord(id: string, doc: { createdAt: string } & CharacterSheet): CharacterRecord {
  const { createdAt, ...sheet } = doc
  return { id, createdAt, sheet }
}
