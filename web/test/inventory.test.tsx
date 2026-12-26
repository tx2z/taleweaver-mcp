import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Inventory } from "../src/components/RestScreen";
import { StringsContext, stringsFor } from "../src/lib/i18n";

const LINE = 10;
const observers: (() => void)[] = [];

beforeEach(() => {
  observers.length = 0;
  globalThis.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      observers.push(() => {
        callback([], this);
      });
    }
    observe = () => undefined;
    unobserve = () => undefined;
    disconnect = () => undefined;
  };
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Lays the inventory out in a section `lines` lines tall, where the "+N más" line takes one of them when shown. */
function layOut(lines: number) {
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(LINE);
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(
    function (this: HTMLElement) {
      return (
        Array.from(this.parentElement?.children ?? []).indexOf(this) * LINE
      );
    },
  );
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(
    function (this: HTMLElement) {
      const more = this.parentElement?.querySelector("p") != null;
      return (lines - (more ? 1 : 0)) * LINE;
    },
  );
}

const items = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `item${String(i)}`,
    name: `Objeto ${String(i)}`,
    quantity: 1,
    equipped: false,
    attuned: false,
  }));

function renderInventory(count: number) {
  render(
    <StringsContext.Provider value={stringsFor("es")}>
      <Inventory items={items(count)} />
    </StringsContext.Provider>,
  );
  act(() => {
    observers.forEach((notify) => {
      notify();
    });
  });
}

it("shows the lines that fit and counts the rest when the room is short", () => {
  layOut(3);
  renderInventory(5);
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByText("+3 más")).toBeTruthy();
  expect(screen.getByRole("list").clientHeight).toBe(2 * LINE);
});

it("shows every item and no count when they all fit", () => {
  layOut(4);
  renderInventory(3);
  expect(screen.queryByText(/más/)).toBeNull();
});
