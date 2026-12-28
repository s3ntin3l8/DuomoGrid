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

async function show({ saved = true, tab = false, proposal = undefined as ChecklistProposal | undefined } = {}) {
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
  await run(() => cards.add(1, [proposal ?? proposalOf()]));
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

  it("leaves a note typed after Apply in place on Undo", async () => {
    await store.load(api, listingId);
    store.draft(listingId, "all.noise", { note: "Typed" });
    await show();
    await press(boxes()[0]!);
    await press(button("Apply")!);
    await run(() => store.draft(listingId, "all.noise", { note: "Typed after" }));
    await press(button("Undo")!);
    expect(store.held(listingId).drafts["all.noise"]?.note).toBe("Typed after");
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

  it("adds an entry of one's own answer by id, and skips it once it is deleted", async () => {
    const own = item({ id: "own1", key: null, group: "own", text: "Cellar" });
    server = [...server, own];
    const mine: ChecklistProposal["answers"][number] = { ...answer("all.noise", "ok", "Dry"), key: null, itemId: "own1", text: "Cellar" };
    await show({ proposal: { ...proposalOf(), answers: [mine], add: [] } });
    await press(button("Apply")!);
    expect(batch).toHaveBeenLastCalledWith({ answers: [{ id: "own1", state: "ok", note: "Dry" }], add: [] });
    server = server.filter((held) => held.id !== "own1");
    await run(() => void store.load(api, listingId));
    await press(button("Undo")!);
    // Nothing is left to take back, so no second request goes out.
    expect(batch).toHaveBeenCalledTimes(1);
  });

  it("cannot choose an entry of one's own that was deleted since the proposal", async () => {
    const gone: ChecklistProposal["answers"][number] = { ...answer("all.noise", "ok", ""), key: null, itemId: "own1", text: "Cellar" };
    await show({ proposal: { ...proposalOf(), answers: [gone], add: [] } });
    expect(card().textContent).toContain("Cellar");
    expect(boxes()[0]!.disabled).toBe(true);
    expect(boxes()[0]!.checked).toBe(false);
  });

  it("waits for an answer still being saved before it sends the batch", async () => {
    await store.load(api, listingId);
    let finish!: () => void;
    put.mockImplementationOnce(
      (key, body) => new Promise((resolve) => (finish = () => resolve(item({ key, ...body })))),
    );
    store.draft(listingId, "all.noise", { note: "Typed" });
    const toast = { saved: vi.fn(), failed: vi.fn() } as unknown as Parameters<typeof store.commit>[1];
    const saving = store.commit(api, toast, listingId, "all.noise");
    await show();
    await press(boxes()[0]!);
    await press(button("Apply")!);
    // Typing on while the answer is out does not let the batch go early.
    await run(() => store.draft(listingId, "all.noise", { note: "Typed more" }));
    expect(batch).not.toHaveBeenCalled();
    await run(finish);
    await saving;
    expect(batch).toHaveBeenCalledTimes(1);
    expect(store.held(listingId).items![0]!.note).toBe("Tram");
  });

  it("follows the boxes on the toast's Retry, and sends nothing once none is checked", async () => {
    await show();
    batch.mockRejectedValueOnce(new Error("offline"));
    await press(button("Apply")!);
    const retry = [...document.querySelectorAll("button")].find((node) => node.textContent === "Retry" && !card().contains(node))!;
    for (const node of boxes()) await press(node);
    await press(retry);
    expect(batch).toHaveBeenCalledTimes(1);
  });

  it("goes away on Dismiss", async () => {
    await show();
    await press(button("Dismiss")!);
    expect(box.textContent).toContain("Home: Dismissed");
    expect(box.querySelector("input[type=checkbox]")).toBeNull();
  });

  it("shows nothing outside a desk", async () => {
    function Bare() {
      const bare = useChecklistProposalCards();
      const made = { proposal: proposalOf(), at: 1, choices: {}, phase: "open" as const, count: 0, error: null };
      return <ChatChecklistProposal card={made} cards={bare} />;
    }
    await run(() => root.render(<Bare />));
    expect(box.innerHTML).toBe("");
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
