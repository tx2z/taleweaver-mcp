import { act, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { EventFeed } from "../src/components/EventFeed"
import * as data from "../src/lib/data"
import type { EventRecord } from "../src/lib/data"
import { D20Die } from "../src/components/D20Die"
import { dieFace, eventSummary } from "../src/lib/feed"

vi.mock("../src/lib/data", () => ({ watchEvents: vi.fn(), loadOlderEvents: vi.fn() }))

const stamp = (n: number) => new Date(Date.UTC(2026, 11, 1, 10, 0, n)).toISOString()

const check = (n: number): EventRecord => ({
  id: `e${String(n)}`,
  type: "check",
  createdAt: stamp(n),
  payload: {
    characterId: "k1",
    characterName: "Lyra",
    label: `Check ${String(n)}`,
    breakdown: {
      kind: "ability_check",
      mode: "none",
      rolls: [n],
      die: n,
      modifiers: [{ label: "DEX", value: 3 }],
      total: n + 3,
      dc: 10,
      outcome: n + 3 >= 10 ? "success" : "failure",
    },
  },
})

/** Events e1..e`total`, newest first, like Firestore returns them. */
const newestFirst = (total: number, count: number) =>
  Array.from({ length: Math.min(count, total) }, (_, i) => check(total - i))

let total = 0
let publish: (events: EventRecord[]) => void = () => undefined

beforeEach(() => {
  vi.mocked(data.watchEvents).mockImplementation((_id, count, onData) => {
    onData(newestFirst(total, count))
    publish = (events) => {
      onData(events.slice(0, count))
    }
    return () => undefined
  })
})

afterEach(() => {
  vi.resetAllMocks()
})

it("summarises a check as character, label and total with the outcome mark", () => {
  expect(eventSummary(check(14))).toBe("Lyra · Check 14 · 17 ✓")
  expect(eventSummary(check(2))).toBe("Lyra · Check 2 · 5 ✗")
})

it("shows one highlighted event with its breakdown and four summaries", () => {
  total = 10
  render(<EventFeed campaignId="c1" />)
  expect(data.watchEvents).toHaveBeenCalledWith("c1", 5, expect.any(Function), expect.any(Function))
  const latest = screen.getByRole("region", { name: "Latest event" })
  expect(latest).toHaveTextContent("Lyra, Check 10: d20 (10) + DEX 3 = 13 vs DC 10: success")
  const previous = within(screen.getByRole("list", { name: "Previous events" })).getAllByRole("listitem")
  expect(previous.map((item) => item.textContent)).toEqual([
    "Lyra · Check 9 · 12 ✓",
    "Lyra · Check 8 · 11 ✓",
    "Lyra · Check 7 · 10 ✓",
    "Lyra · Check 6 · 9 ✗",
  ])
  for (const element of [latest, ...previous]) expect(element.closest(".retro, .font-pixel")).toBeNull()
})

it("updates the compact feed live", () => {
  total = 6
  render(<EventFeed campaignId="c1" />)
  publish(newestFirst(7, 5))
  return waitFor(() => {
    expect(screen.getByRole("region", { name: "Latest event" })).toHaveTextContent("Check 7")
  })
})

it("opens the full history with every breakdown and pages older events", async () => {
  total = 31
  vi.mocked(data.loadOlderEvents).mockResolvedValue([check(1)])
  render(<EventFeed campaignId="c1" />)
  await userEvent.click(screen.getByRole("button", { name: "Show all" }))
  const dialog = await screen.findByRole("dialog", { hidden: true })
  expect(data.watchEvents).toHaveBeenCalledWith("c1", 30, expect.any(Function), expect.any(Function))
  expect(within(dialog).getAllByRole("listitem", { hidden: true })).toHaveLength(30)
  expect(within(dialog).getAllByText(/d20 \(\d+\) \+ DEX 3 = \d+ vs DC 10/)).toHaveLength(30)

  await userEvent.click(within(dialog).getByRole("button", { name: "Load more", hidden: true }))
  expect(data.loadOlderEvents).toHaveBeenCalledWith("c1", "e2", 30)
  await waitFor(() => {
    expect(within(dialog).getAllByRole("listitem", { hidden: true })).toHaveLength(31)
  })
  expect(within(dialog).queryByRole("button", { name: "Load more", hidden: true })).not.toBeInTheDocument()
})

it("keeps the history live and closes with Escape", async () => {
  total = 3
  render(<EventFeed campaignId="c1" />)
  await userEvent.click(screen.getByRole("button", { name: "Show all" }))
  const dialog = await screen.findByRole("dialog", { hidden: true })
  expect(within(dialog).queryByRole("button", { name: "Load more", hidden: true })).not.toBeInTheDocument()
  publish(newestFirst(4, 30))
  await waitFor(() => {
    expect(within(dialog).getAllByRole("listitem", { hidden: true })).toHaveLength(4)
  })
  await userEvent.keyboard("{Escape}")
  await waitFor(() => {
    expect(screen.queryByRole("dialog", { hidden: true })).not.toBeInTheDocument()
  })
})

it("shows the natural d20 and animates it only for events that arrive live", () => {
  total = 6
  render(<EventFeed campaignId="c1" />)
  expect(screen.getByRole("img", { name: "d20 showing 6" })).not.toHaveClass("motion-safe:animate-d20")
  act(() => {
    publish(newestFirst(7, 5))
  })
  const die = screen.getByRole("img", { name: "d20 showing 7" })
  expect(die).toHaveClass("motion-safe:animate-d20")
})

it("glows on a natural 20 and a natural 1 and is a plain static die otherwise", () => {
  const face = (value: number, glow?: "hit" | "miss") => (
    <D20Die face={glow === undefined ? { value } : { value, glow }} animate={false} />
  )
  const { rerender } = render(face(20, "hit"))
  expect(screen.getByRole("img", { name: "d20 showing 20" }).getAttribute("class")).toContain("#c9a45c")
  rerender(face(1, "miss"))
  expect(screen.getByRole("img", { name: "d20 showing 1" }).getAttribute("class")).toContain("#e5484d")
  rerender(face(12))
  const plain = screen.getByRole("img", { name: "d20 showing 12" }).getAttribute("class") ?? ""
  expect(plain).not.toContain("drop-shadow")
  expect(plain).not.toContain("animate")
})

it("takes the die from the natural d20 of a check and the total of a roll", () => {
  expect(dieFace(check(17))).toEqual({ value: 17 })
  expect(dieFace(check(20))).toEqual({ value: 20, glow: "hit" })
  expect(dieFace(check(1))).toEqual({ value: 1, glow: "miss" })
  expect(dieFace({ type: "recap", createdAt: stamp(1), payload: { n: 1 } })).toBeUndefined()
  expect(dieFace({ type: "map", createdAt: stamp(1), payload: { text: "x" } })).toBeUndefined()
})

it("glows on the critical range of an attack, not only on a natural 20", () => {
  const attack = check(19)
  if (attack.type !== "check" || attack.payload.breakdown === undefined) throw new Error("fixture")
  const critical = {
    ...attack,
    payload: { ...attack.payload, breakdown: { ...attack.payload.breakdown, critical: "hit" as const } },
  }
  expect(dieFace(critical)).toEqual({ value: 19, glow: "hit" })
})

it("shows the d20 of a free roll that keeps one d20 and the total of any other roll", () => {
  const roll = (
    expression: string,
    terms: Extract<EventRecord, { type: "roll" }>["payload"]["breakdown"]["terms"],
    total: number,
  ): EventRecord => ({
    id: "r",
    type: "roll",
    createdAt: stamp(1),
    payload: { breakdown: { kind: "dice", expression, critical: false, terms, total } },
  })
  const d20 = (value: number) => ({
    kind: "dice" as const,
    sign: 1 as const,
    count: 1,
    sides: 20,
    subtotal: value,
    rolls: [{ value, kept: true }],
  })
  const plus5 = { kind: "constant" as const, value: 5 }
  expect(dieFace(roll("1d20+5", [d20(20), plus5], 25))).toEqual({ value: 20, glow: "hit" })
  expect(dieFace(roll("1d20+5", [d20(12), plus5], 17))).toEqual({ value: 12 })
  expect(dieFace(roll("1d20+1d20", [d20(12), d20(3)], 15))).toEqual({ value: 15 })
  expect(dieFace(roll("1d20-5", [{ ...d20(12), sign: -1 as const }, plus5], 7))).toEqual({ value: 7 })
})

it("keeps events that leave the live window and disables Load more while loading", async () => {
  total = 31
  let release: (page: EventRecord[]) => void = () => undefined
  vi.mocked(data.loadOlderEvents).mockReturnValue(new Promise((resolve) => (release = resolve)))
  render(<EventFeed campaignId="c1" />)
  await userEvent.click(screen.getByRole("button", { name: "Show all" }))
  const dialog = await screen.findByRole("dialog", { hidden: true })
  const more = within(dialog).getByRole("button", { name: "Load more", hidden: true })
  await userEvent.click(more)
  expect(more).toBeDisabled()
  act(() => {
    release([check(1), check(2)])
  })
  await waitFor(() => {
    expect(within(dialog).getAllByRole("listitem", { hidden: true })).toHaveLength(31)
  })
  act(() => {
    publish(newestFirst(32, 30))
  })
  await waitFor(() => {
    expect(within(dialog).getAllByRole("listitem", { hidden: true })).toHaveLength(32)
  })
})
