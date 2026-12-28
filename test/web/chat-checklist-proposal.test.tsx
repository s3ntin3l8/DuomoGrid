/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChecklistBatch, ChecklistItem, ChecklistProposal, DeskListing } from "../../web/src/api";
import { ChatChecklistProposal, useChecklistProposalCards } from "../../web/src/ChatChecklistProposal";
import { DeskProposals, type ProposalDesk } from "../../web/src/ChatProposal";
import * as store from "../../web/src/checklist";
import { Checklist } from "../../web/src/listing/Checklist";
import { Toaster } from "../../web/src/ui/Toast";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item = (over: Partial<ChecklistItem>): ChecklistItem => ({
  id: null, key: "all.noise", group: "all", text: "Noise with the windows open", state: "open", note: "", updatedAt: null, ...over,
});

/** A small server: it holds the items and applies a batch to them. */
let server: ChecklistItem[];
let listingId: string;
let root: Root;
let box: HTMLElement;

const batch = vi.fn(async (body: ChecklistBatch) => {
  for (const answer of body.answers ?? []) {
    const ref = "key" in answer ? answer.key : answer.id;
    server = server.map((held) => (store.refOf(held) === ref ? { ...held, state: answer.state, note: answer.note } : held));
  }
  const added = (body.add ?? []).map((entry, at) => item({ id: `new${at}`, key: null, group: "own", ...entry }));
  server = [...server.filter((held) => !body.remove?.includes(held.id!)), ...added];
  return { items: server, added: added.map((entry) => entry.id!) };
});
const load = vi.fn(async () => server);
const put = vi.fn(async (key: string, body: { state: ChecklistItem["state"]; note: string }) => {
  server = server.map((held) => (held.key === key ? { ...held, ...body } : held));
  return server.find((held) => held.key === key)!;
});
const api = { load, put, add: vi.fn(), patch: vi.fn(), remove: vi.fn() };

beforeEach(() => {
  vi.clearAllMocks();
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  // The checklists live outside React, so each test has its own listing.
  listingId = crypto.randomUUID();
  server = [item({}), item({ key: "all.light", text: "Daylight" })];
});

afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
});

const answer = (key: string, state: "ok" | "problem", note: string): ChecklistProposal["answers"][number] => ({
  key, itemId: null, text: key, before: { state: "open", note: "" }, after: { state, note }, source: "user", note: "",
});

const proposalOf = (): ChecklistProposal => ({
  id: "p",
  listingId,
  title: "Home",
  answers: [answer("all.noise", "problem", "Tram"), answer("all.light", "ok", "")],
  add: [{ text: "Lift", state: "open", note: "", source: "user", sourceNote: "" }],
});

let cards: ReturnType<typeof useChecklistProposalCards>;

function Cards() {
  cards = useChecklistProposalCards();
  return cards.cards.map((card) => <ChatChecklistProposal key={card.proposal.id} card={card} cards={cards} />);
}

const wait = () => new Promise((resolve) => setTimeout(resolve, 10));
const run = (work: () => void) =>
  act(async () => {
    work();
    await wait();
  });

async function show({ saved = true, tab = false } = {}) {
  const row = { id: listingId, listing: { title: "Home" } } as unknown as DeskListing;
  const desk = { rows: saved ? [row] : [], checklist: () => ({ load, batch }) } as unknown as ProposalDesk;
  if (tab) store.setOpen(listingId, true);
  await run(() =>
    root.render(
      <DeskProposals.Provider value={desk}>
        {tab ? <Checklist listingId={listingId} api={api} /> : null}
        <Cards />
        <Toaster />
      </DeskProposals.Provider>,
    ),
  );
  await run(() => cards.add(1, [proposalOf()]));
}

const card = () => box.querySelector(".chat-proposal")!;
const boxes = () => [...card().querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
const button = (name: string) => [...document.querySelectorAll("button")].find((node) => node.textContent === name);
const press = (node: Element) => run(() => (node as HTMLElement).click());

describe("the card for proposed checklist answers", () => {
  it("shows one row per answer and new entry, and sends only the checked ones", async () => {
    await show();
    expect(card().textContent).toContain("Proposed checklist answers for Home");
    expect(card().textContent).toContain("Noise with the windows open");
    expect(card().textContent).toContain("Now: Open");
    expect(card().textContent).toContain("New: Problem · Tram");
    expect(card().querySelector("h4")!.textContent).toBe("New entries");
    await press(boxes()[1]!);
    await press(button("Apply")!);
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch).toHaveBeenCalledWith({
      answers: [{ key: "all.noise", state: "problem", note: "Tram" }],
      add: [{ text: "Lift", state: "open", note: "" }],
    });
    expect(box.textContent).toContain("Home: 2 entries saved");
  });

  it("cannot apply with nothing checked", async () => {
    await show();
    for (const node of boxes()) await press(node);
    expect((button("Apply") as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps the choices after a failed save and retries", async () => {
    await show();
    await press(boxes()[2]!);
    batch.mockRejectedValueOnce(new Error("offline"));
    await press(button("Apply")!);
    expect(card().textContent).toContain("offline");
    expect(boxes().map((node) => node.checked)).toEqual([true, true, false]);
    await press(button("Retry")!);
    expect(batch).toHaveBeenCalledTimes(2);
    expect(batch.mock.calls[1]).toEqual(batch.mock.calls[0]);
    expect(box.textContent).toContain("2 entries saved");
  });

  it("undoes the answers and the added entries in one request", async () => {
    await show();
    const before = server;
    await press(button("Apply")!);
    await press(button("Undo")!);
    expect(batch).toHaveBeenLastCalledWith({
      answers: [
        { key: "all.noise", state: "open", note: "" },
        { key: "all.light", state: "open", note: "" },
      ],
      remove: ["new0"],
    });
    expect(server).toEqual(before);
    expect(store.held(listingId).items).toEqual(before);
    expect(box.textContent).toContain("Home: Undone");
  });

  it("unchecks an answer that has changed since the proposal", async () => {
    server = [item({ state: "ok", note: "Quiet" }), server[1]!];
    await show();
    expect(card().textContent).toContain("Changed since the proposal, which expected: Open");
    expect(boxes().map((node) => node.checked)).toEqual([false, true, true]);
  });

  it("keeps an unsaved draft unless its row is checked", async () => {
    await store.load(api, listingId);
    store.draft(listingId, "all.noise", { note: "Typed" });
    await show();
    expect(card().textContent).toContain("Now: Open · Typed");
    expect(card().textContent).toContain("is not saved yet");
    expect(boxes()[0]!.checked).toBe(false);
    await press(button("Apply")!);
    expect(store.held(listingId).drafts["all.noise"]?.note).toBe("Typed");
  });

  it("replaces an unsaved draft when its row is checked", async () => {
    await store.load(api, listingId);
    store.draft(listingId, "all.noise", { note: "Typed" });
    await show();
    await press(boxes()[0]!);
    await press(button("Apply")!);
    expect(store.held(listingId).drafts["all.noise"]).toBeUndefined();
    expect(store.held(listingId).items![0]!.note).toBe("Tram");
  });

  it("returns a replaced draft as unsaved after Undo, without saving it", async () => {
    await store.load(api, listingId);
    store.draft(listingId, "all.noise", { note: "Typed" });
    await show();
    await press(boxes()[0]!);
    await press(button("Apply")!);
    await press(button("Undo")!);
    expect(server[0]).toMatchObject({ state: "open", note: "" });
    expect(store.held(listingId).drafts["all.noise"]).toMatchObject({ note: "Typed", sending: false });
  });

  it("reads again a checklist the desk already holds", async () => {
    await store.load(api, listingId);
    server = [item({ state: "ok", note: "Quiet" }), server[1]!];
    await show();
    expect(card().textContent).toContain("Changed since the proposal");
    expect(boxes()[0]!.checked).toBe(false);
  });

  it("says so in the card only, and blocks Apply, when rereading a held checklist fails", async () => {
    await store.load(api, listingId);
    load.mockRejectedValueOnce(new Error("offline"));
    await show();
    expect(card().textContent).toContain("Could not load the checklist.");
    expect(store.held(listingId).loadFailed).toBe(false);
    expect((button("Apply") as HTMLButtonElement).disabled).toBe(true);
    await press(button("Try again")!);
    expect((button("Apply") as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows the applied answers in an open checklist, and a list read before does not undo them", async () => {
    await show({ tab: true });
    let late!: (items: ChecklistItem[]) => void;
    const stale = server;
    load.mockImplementationOnce(() => new Promise((resolve) => (late = resolve)));
    const reading = store.load(api, listingId);
    await press(button("Apply")!);
    await run(() => late(stale));
    await reading;
    expect(box.querySelector(".cl")!.textContent).toContain("2 of 3 checked, 1 problem");
    expect(box.querySelector(".cl textarea")!.textContent).toBe("Tram");
  });

  it("offers Try again when the checklist cannot be read", async () => {
    load.mockRejectedValueOnce(new Error("offline"));
    await show();
    expect(card().textContent).toContain("Could not load the checklist.");
    expect((button("Apply") as HTMLButtonElement).disabled).toBe(true);
    await press(button("Try again")!);
    expect(boxes()).toHaveLength(3);
  });

  it("can only be dismissed once the listing is gone", async () => {
    await show({ saved: false });
    expect(card().textContent).toContain("This listing is no longer saved.");
    expect([...card().querySelectorAll("button")].map((node) => node.textContent)).toEqual(["Dismiss"]);
    expect(load).not.toHaveBeenCalled();
  });

  it("has the button on the checklist only when the assistant can be asked", async () => {
    store.setOpen(listingId, true);
    const fill = vi.fn();
    await run(() => root.render(<Checklist listingId={listingId} api={api} />));
    expect(button("Fill in my viewing notes")).toBeUndefined();
    await run(() => root.render(<Checklist listingId={listingId} api={api} onFill={fill} />));
    await press(button("Fill in my viewing notes")!);
    expect(fill).toHaveBeenCalledTimes(1);
  });
});
