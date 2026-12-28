/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeskListing, ListingProposal } from "../../web/src/api";
import { ChatProposal, DeskProposals, useProposalCards, type ProposalCards, type ProposalDesk } from "../../web/src/ChatProposal";
import { Toaster } from "../../web/src/ui/Toast";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const field = (name: string, before: unknown, after: unknown) => ({ field: name, before, after, source: "user" as const, note: "" });

const proposalOf = (fields: ListingProposal["fields"], changes: ListingProposal["changes"] = {}): ListingProposal => ({
  id: "p1",
  listingId: "a",
  title: "Home a",
  fields,
  changes,
});

const rowOf = (over: object = {}, listing: object = {}) =>
  ({
    id: "a",
    status: "open",
    notes: "",
    offlineSince: null,
    descriptionFindings: null,
    listing: { title: "Home a", offer: "buy", ...listing },
    ...over,
  }) as unknown as DeskListing;

let host: HTMLDivElement | undefined;
let root: Root | undefined;
let cards: ProposalCards;

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = "";
});

function Harness({ desk }: { desk: ProposalDesk | null }) {
  cards = useProposalCards();
  return (
    <DeskProposals.Provider value={desk}>
      {cards.cards.map((card) => (
        <ChatProposal key={card.proposal.id} card={card} cards={cards} />
      ))}
      <Toaster />
    </DeskProposals.Provider>
  );
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const run = (work: () => void) =>
  act(async () => {
    work();
    await settle();
  });

function deskOf(row: DeskListing | null, over: Partial<ProposalDesk> = {}): ProposalDesk {
  return { rows: row ? [row] : [], states: [{ id: "HE", name: "Hesse" }] as ProposalDesk["states"], save: vi.fn(async () => {}), read: vi.fn(async () => {}), events: vi.fn(), checklist: vi.fn(), ...over };
}

async function show(desk: ProposalDesk | null, proposal: ListingProposal) {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await run(() => root!.render(<Harness desk={desk} />));
  await run(() => cards.add(0, [proposal]));
}

const card = () => document.querySelector<HTMLElement>(".chat-proposal")!;
const button = (label: string) => [...document.querySelectorAll("button")].find((found) => found.textContent === label)!;
const rows = () => [...card().querySelectorAll("li")].map((item) => [item.querySelector("label")!.textContent, item.querySelector("strong")!.textContent]);

describe("the words and units of a proposed value", () => {
  it("names every kind of field as the forms do", async () => {
    const unit = (over: object) => ({ label: "EG", areaM2: 60, coldRentEur: 500.5, vacant: false, ...over });
    const fields = [
      field("status", null, "visit"),
      field("notes", "", "Quiet"),
      field("offerEur", null, 100000),
      field("offerAnswer", null, "countered"),
      field("passReason", null, "price"),
      field("offerMadeOn", null, "2026-03-04"),
      field("propertyType", null, "house"),
      field("state", null, "HE"),
      field("district", null, "North"),
      field("yearBuilt", null, 1998),
      field("latitude", null, 49.123456),
      field("clearPoint", false, true),
      field("offline", true, false),
      field("units", [], [unit({}), unit({ label: "", areaM2: null, vacant: true }), unit({ coldRentEur: null })]),
      field("valuation", null, { kind: "detached", storeys: 2, cellar: true, attic: "flat", homes: null }),
      field("valuation.cellar", null, false),
      field("valuation.ownershipShare", null, 0.123456),
      field("valuation.yieldPercent", null, 4.5),
      field("valuation.sourceNote", null, "BORIS"),
      field("valuation.rentIndex", null, { id: "city", options: ["a", "b"] }),
      field("priceEur", null, 300000),
      field("somethingNew", null, "x"),
    ];
    const valuation = Object.fromEntries(fields.map((item) => [item.field.slice("valuation.".length), item.after]));
    await show(deskOf(rowOf({ descriptionFindings: {} })), proposalOf(fields, { valuation }));
    const found = new Map(rows() as [string, string][]);
    const values = [...found.values()];
    expect(values).toHaveLength(fields.length);
    expect(found.get("Status")).toBe("New: Visit");
    expect(found.get("somethingNew")).toBe("New: x");
    expect(values).toContain("New: Hesse");
    expect(values).toContain("New: North");
    expect(values).toContain("New: 1998");
    expect(values).toContain("New: 49.12346");
    expect(values).toContain("New: removed");
    expect(values).toContain("New: no");
    expect(values).toContain("New: 0.123456");
    expect(values).toContain("New: city: a, b");
    expect(values.find((value) => value.includes("; "))).toContain("EG, 60 m²");
  });

  it("names a cold rent, a set point and a rent index without options", async () => {
    const fields = [field("priceEur", null, 900), field("clearPoint", true, false), field("offline", false, true), field("valuation.rentIndex", null, { id: "city", options: [] })];
    const changes = { valuation: { rentIndex: { id: "city", options: [] } } };
    await show(deskOf(rowOf({ descriptionFindings: {} }, { offer: "rent" })), proposalOf(fields, changes));
    expect(rows()[0][0]).toBe("Cold rent");
    expect(rows().slice(1).map((row) => row[1])).toEqual(["New: set", "New: yes", "New: city"]);
  });
});

describe("a card without its listing or its detail", () => {
  const estimate = proposalOf([field("units", [], [])]);

  it("is not there without a desk", async () => {
    await show(null, estimate);
    expect(card()).toBeNull();
  });

  it("can only be dismissed once the listing is gone", async () => {
    await show(deskOf(null), estimate);
    expect(card().textContent).toContain("This listing is no longer saved.");
    expect(button("Apply")).toBeUndefined();
    await run(() => button("Dismiss").click());
    expect(card().textContent).toBe("Home a: Dismissed");
  });

  it("reads the listing, and offers to try again when that fails", async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error("no")).mockReturnValue(new Promise(() => {}));
    await show(deskOf(rowOf(), { read }), estimate);
    expect(card().textContent).toContain("Could not read the listing.");
    expect(button("Apply").disabled).toBe(true);
    await run(() => button("Try again").click());
    expect(read).toHaveBeenCalledTimes(2);
    expect(card().textContent).toContain("Reading the listing…");
  });
});

describe("saving a proposal", () => {
  const rooms = proposalOf([field("rooms", 3, 4)], { rooms: 4 });
  const listed = () => rowOf({}, { rooms: 3 });

  it("says why it failed, also when the reason is no Error", async () => {
    await show(deskOf(listed(), { save: vi.fn().mockRejectedValue("offline") }), rooms);
    await run(() => button("Apply").click());
    expect(card().querySelector('[role="alert"]')?.textContent).toBeTruthy();
  });

  it("waits while it saves and takes no second press", async () => {
    const save = vi.fn(() => new Promise<void>(() => {}));
    await show(deskOf(listed(), { save }), rooms);
    await run(() => button("Apply").click());
    const [apply, dismiss] = [...card().querySelectorAll("button")];
    expect(apply.getAttribute("aria-busy")).toBe("true");
    expect(dismiss.disabled).toBe(true);
    await run(() => cards.apply({ id: "p1", body: {}, back: null, count: 1, save }));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("offers Retry when Undo fails", async () => {
    const save = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("busy")).mockResolvedValue(undefined);
    await show(deskOf(listed(), { save }), rooms);
    await run(() => button("Apply").click());
    expect(card().textContent).toBe("Home a: 1 value saved");
    await run(() => button("Undo").click());
    await run(() => button("Retry").click());
    expect(save.mock.calls.map((call) => call[1])).toEqual([{ rooms: 4 }, { rooms: 3 }, { rooms: 3 }]);
    expect(card().textContent).toBe("Home a: Undone");
  });

  it("offers no Undo for an approximate point", async () => {
    const point = proposalOf([field("latitude", 1, 2), field("longitude", 3, 4)], { latitude: 2, longitude: 4 });
    await show(deskOf(rowOf({}, { latitude: 1, longitude: 3, locationPrecision: "approximate" })), point);
    await run(() => button("Apply").click());
    expect(button("Undo")).toBeUndefined();
  });

  it("replaces the card of the same answer and keeps the others", async () => {
    await show(deskOf(listed()), rooms);
    await run(() => cards.add(1, [{ ...rooms, id: "p2" }]));
    await run(() => cards.add(0, [{ ...rooms, id: "p3" }]));
    expect(cards.cards.map((item) => item.proposal.id)).toEqual(["p2", "p3"]);
  });

  it("changes only the card that was touched", async () => {
    await show(deskOf(listed()), rooms);
    await run(() => cards.add(1, [{ ...rooms, id: "p2" }]));
    await run(() => document.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    expect(cards.cards.map((item) => Object.keys(item.choices))).toEqual([["rooms"], []]);
    await run(() => button("Dismiss").click());
    expect(cards.cards.map((item) => item.phase)).toEqual(["dismissed", "open"]);
  });

  it("retries what was sent when no card offered anything newer", async () => {
    // Without the desk no card is drawn, so nothing is offered.
    const save = vi.fn().mockRejectedValueOnce(new Error("busy")).mockResolvedValue(undefined);
    await show(null, rooms);
    await run(() => cards.apply({ id: "p1", body: { rooms: 4 }, back: null, count: 1, save }));
    await run(() => button("Retry").click());
    expect(save.mock.calls.map((call) => call[1])).toEqual([{ rooms: 4 }, { rooms: 4 }]);
  });

  it("shows the id of a state the desk has no name for", async () => {
    await show(deskOf(listed()), proposalOf([field("state", null, "XX")]));
    expect(rows()[0][1]).toBe("New: XX");
  });
});
