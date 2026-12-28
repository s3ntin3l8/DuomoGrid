/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeskListing, EventProposal, EventProposalFields, ListingEvent } from "../../web/src/api";
import { ChatEventProposal, useEventProposalCards, type EventProposalCards } from "../../web/src/ChatEventProposal";
import { DeskProposals, type ProposalDesk } from "../../web/src/ChatProposal";
import type { EventActions } from "../../web/src/listing/Events";
import { Toaster } from "../../web/src/ui/Toast";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fields = (over: Partial<EventProposalFields> = {}): EventProposalFields => ({
  kind: "viewing",
  title: null,
  startsAt: "2099-05-04T12:00:00.000Z",
  allDay: false,
  durationMinutes: 45,
  note: "Ring twice",
  ...over,
});

const added: EventProposal = {
  id: "p1",
  listingId: "a",
  title: "Home a",
  eventId: null,
  before: null,
  after: fields(),
  source: "user",
  note: "From your message.",
};

const changed: EventProposal = {
  ...added,
  eventId: "e1",
  before: fields(),
  after: fields({ startsAt: "2099-05-05T12:00:00.000Z" }),
};

const stored = (over: Partial<ListingEvent> = {}) =>
  ({ id: "e1", listingId: "a", origin: "user", ...fields(), ...over }) as ListingEvent;

const rowOf = (events: ListingEvent[] | null) =>
  ({ id: "a", listing: { title: "Home a" }, events }) as unknown as DeskListing;

let root: Root | undefined;
let cards: EventProposalCards;

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = "";
});

function Harness({ desk }: { desk: ProposalDesk }) {
  cards = useEventProposalCards();
  return (
    <DeskProposals.Provider value={desk}>
      {cards.cards.map((card) => (
        <ChatEventProposal key={card.proposal.id} card={card} cards={cards} />
      ))}
      <Toaster />
    </DeskProposals.Provider>
  );
}

const run = (work: () => void) =>
  act(async () => {
    work();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });

function actionsOf(over: Partial<EventActions> = {}): EventActions {
  return { add: vi.fn(async () => stored({ id: "new" })), save: vi.fn(async () => {}), remove: vi.fn(async () => {}), ...over };
}

function deskOf(rows: DeskListing[], actions: EventActions, read = vi.fn(async () => {})): ProposalDesk {
  return { rows, states: [], save: vi.fn(async () => {}), read, events: () => actions, checklist: vi.fn() };
}

async function show(desk: ProposalDesk, proposal: EventProposal) {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await run(() => root!.render(<Harness desk={desk} />));
  await run(() => cards.add(0, [proposal]));
}

const card = () => document.querySelector<HTMLElement>(".chat-proposal")!;
const button = (label: string) => [...document.querySelectorAll("button")].find((found) => found.textContent === label)!;

describe("a card for a new viewing or deadline", () => {
  it("shows the entry, applies it once however often it is pressed, and undoes it by removing it", async () => {
    const actions = actionsOf();
    await show(deskOf([rowOf([])], actions), added);
    expect(card().textContent).toContain("Proposed viewing for Home a");
    expect(card().textContent).toContain("45");
    expect(card().textContent).toContain("Ring twice");
    expect(card().textContent).toContain("you said · From your message.");
    expect(card().textContent).not.toContain("This is in the past.");
    await run(() => {
      button("Apply").click();
      button("Apply").click();
    });
    expect(actions.add).toHaveBeenCalledTimes(1);
    expect(actions.add).toHaveBeenCalledWith(added.after);
    expect(card().textContent).toBe("Home a: Added");
    await run(() => button("Undo").click());
    expect(actions.remove).toHaveBeenCalledWith("new");
    expect(card().textContent).toBe("Home a: Undone");
  });

  it("keeps the card after a failed save and retries", async () => {
    const add = vi.fn().mockRejectedValueOnce(new Error("No room")).mockResolvedValue(stored());
    await show(deskOf([rowOf(null)], actionsOf({ add })), added);
    await run(() => button("Apply").click());
    expect(card().querySelector('[role="alert"]')?.textContent).toBe("No room");
    await run(() => button("Retry").click());
    expect(add).toHaveBeenCalledTimes(2);
    expect(card().textContent).toBe("Home a: Added");
  });

  it("retries from the toast", async () => {
    const add = vi.fn().mockRejectedValueOnce(new Error("No room")).mockResolvedValue(stored());
    await show(deskOf([rowOf([])], actionsOf({ add })), added);
    await run(() => button("Apply").click());
    await run(() => document.querySelector<HTMLButtonElement>(".ui-toast-action")!.click());
    expect(add).toHaveBeenCalledTimes(2);
    expect(card().textContent).toBe("Home a: Added");
  });

  it("shows the entry's own title, and neither a length nor a note when there is none", async () => {
    const bare = { ...added, note: "", after: fields({ title: "Second visit", durationMinutes: null, note: "" }) };
    await show(deskOf([rowOf([])], actionsOf()), bare);
    expect(card().textContent).toContain("Second visit");
    expect(card().textContent).not.toContain("min");
    expect(card().querySelector(".chat-proposal-note")).toBeNull();
  });

  it("draws nothing without a desk", async () => {
    root = createRoot(document.body.appendChild(document.createElement("div")));
    function Bare() {
      cards = useEventProposalCards();
      return cards.cards.map((held) => <ChatEventProposal key={held.proposal.id} card={held} cards={cards} />);
    }
    await run(() => root!.render(<Bare />));
    await run(() => cards.add(0, [added]));
    expect(document.querySelector(".chat-proposal")).toBeNull();
  });

  it("can be dismissed", async () => {
    const actions = actionsOf();
    await show(deskOf([rowOf([])], actions), added);
    await run(() => button("Dismiss").click());
    expect(card().textContent).toBe("Home a: Dismissed");
    expect(actions.add).not.toHaveBeenCalled();
  });

  it("says that a start has passed and still applies", async () => {
    const past = { ...added, after: fields({ kind: "deadline", startsAt: "2000-01-01", allDay: true, durationMinutes: null }) };
    await show(deskOf([rowOf([])], actionsOf()), past);
    expect(card().textContent).toContain("Proposed deadline for Home a");
    expect(card().textContent).toContain("all day");
    expect(card().textContent).toContain("This is in the past.");
    expect(button("Apply").disabled).toBe(false);
  });

  it("can only be dismissed once the listing is gone", async () => {
    await show(deskOf([], actionsOf()), added);
    expect(card().textContent).toContain("This listing is no longer saved.");
    expect(button("Apply")).toBeUndefined();
    expect(button("Dismiss")).toBeDefined();
  });
});

describe("a card for a changed entry", () => {
  const changes = () => [...card().querySelectorAll("li")].map((item) => item.querySelector(".chat-proposal-field")!.textContent);

  it("shows only what changes, sends only that, and undo puts the earlier fields back", async () => {
    const actions = actionsOf();
    await show(deskOf([rowOf([stored()])], actions), changed);
    expect(changes()).toEqual(["Date and time"]);
    expect(card().textContent).not.toContain("Changed since");
    await run(() => button("Apply").click());
    expect(actions.save).toHaveBeenLastCalledWith("e1", { startsAt: changed.after.startsAt, allDay: false });
    expect(card().textContent).toBe("Home a: Entry changed");
    await run(() => button("Undo").click());
    expect(actions.save).toHaveBeenLastCalledWith("e1", { startsAt: changed.before!.startsAt, allDay: false, durationMinutes: 45 });
  });

  it("says when the entry has changed since and shows the value now", async () => {
    const actions = actionsOf();
    await show(deskOf([rowOf([stored({ note: "Bring the plan" })])], actions), changed);
    expect(changes()).toEqual(["Date and time", "Note"]);
    expect(card().textContent).toContain("Now: Bring the plan");
    expect(card().textContent).toContain("Changed since the proposal, which expected: Ring twice");
    await run(() => button("Apply").click());
    // The later note stays.
    expect(actions.save).toHaveBeenLastCalledWith("e1", { startsAt: changed.after.startsAt, allDay: false });
  });

  it("names a new kind, title, duration and note, each with its value now", async () => {
    const actions = actionsOf();
    const proposal = { ...changed, after: fields({ kind: "deadline", title: "Sign", durationMinutes: null, note: "" }) };
    await show(deskOf([rowOf([stored()])], actions), proposal);
    expect(changes()).toEqual(["Kind", "Title", "Duration", "Note"]);
    const values = [...card().querySelectorAll(".chat-proposal-values")].map((item) => item.textContent);
    expect(values).toEqual([
      "Now: ViewingNew: Deadline",
      "Now: emptyNew: Sign",
      "Now: 45 minNew: empty",
      "Now: Ring twiceNew: empty",
    ]);
    await run(() => button("Apply").click());
    expect(actions.save).toHaveBeenLastCalledWith("e1", { kind: "deadline", title: "Sign", durationMinutes: null, note: "" });
    await run(() => button("Undo").click());
    expect(actions.save).toHaveBeenLastCalledWith("e1", { kind: "viewing", title: null, durationMinutes: 45, note: "Ring twice" });
  });

  it("can only be dismissed once the entry is gone", async () => {
    await show(deskOf([rowOf([])], actionsOf()), changed);
    expect(card().textContent).toContain("This entry is no longer there.");
    expect(button("Apply")).toBeUndefined();
    expect(button("Dismiss")).toBeDefined();
  });

  it("reads the listing first when only its list row is there", async () => {
    const read = vi.fn(() => new Promise<void>(() => {}));
    await show(deskOf([rowOf(null)], actionsOf(), read), changed);
    expect(read).toHaveBeenCalledWith("a");
    expect(card().textContent).toContain("Reading the listing…");
    expect(button("Apply").disabled).toBe(true);
  });
});
