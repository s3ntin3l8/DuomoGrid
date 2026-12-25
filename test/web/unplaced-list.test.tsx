/**
 * @vitest-environment jsdom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UnplacedList } from "../../web/src/UnplacedList";
import type { DeskListing } from "../../web/src/api";

function row(id: string, offer: "buy" | "rent", score: number | null): DeskListing {
  return {
    id,
    listing: { title: `Home ${id}`, city: "München", offer, priceEur: 1200 },
    analysis: { score },
  } as unknown as DeskListing;
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the list under the map", () => {
  it("shows title, city, offer, price and score, and never a score for a rental", () => {
    act(() => root.render(<UnplacedList rows={[row("a", "buy", 72), row("b", "rent", null), row("c", "buy", null)]} onOpen={() => {}} onPlace={() => {}} />));
    const items = [...host.querySelectorAll("button.item")].map((button) => [...button.children].map((child) => child.textContent));
    expect(items).toEqual([
      ["Home a", "72", "München · Buy", "€1,200"],
      ["Home b", "Rent", "München · Rent", "€1,200"],
      ["Home c", "—", "München · Buy", "€1,200"],
    ]);
  });

  it("opens the listing that was clicked", () => {
    const onOpen = vi.fn();
    act(() => root.render(<UnplacedList rows={[row("a", "buy", 72), row("b", "buy", 50)]} onOpen={onOpen} onPlace={() => {}} />));
    act(() => host.querySelectorAll("button.item")[1]?.click());
    expect(onOpen).toHaveBeenCalledExactlyOnceWith("b");
  });

  it("renders nothing when every listing has a point", () => {
    act(() => root.render(<UnplacedList rows={[]} onOpen={() => {}} onPlace={() => {}} />));
    expect(host.innerHTML).toBe("");
  });
});
