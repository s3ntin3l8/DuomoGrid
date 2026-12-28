/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountDesk, resetDevice, ROWS, run, stubServer, unmountDesk } from "./desk-mount";

type Entry = { id: string; title: string; scope: "listing" | "compare" | "portfolio"; listings: { id: string; title: string }[]; updatedAt?: string };

const home = (id: string) => ({ id, title: `Home ${id}` });
const ENTRIES: Record<string, Entry[]> = {
  p1: [
    { id: "c1", title: "Is the roof fine?", scope: "listing", listings: [home("b")] },
    { id: "c2", title: "And the gone one?", scope: "listing", listings: [] },
    { id: "c3", title: "Which of the two?", scope: "compare", listings: [home("a"), home("b")] },
  ],
  p2: [{ id: "c9", title: "Sam's own question", scope: "portfolio", listings: [] }],
};
const at = ({ updatedAt = new Date().toISOString(), ...entry }: Entry) => ({ ...entry, createdAt: updatedAt, updatedAt });

let me: string | null;
let held: typeof ENTRIES;
let listFails: boolean;
/** The status that reading or deleting one conversation answers with, instead of the conversation. */
let entryFails: number | null;
let chats: { conversationId: string | null; listingId: string | null; listingIds?: string[]; messages: { content: string }[] }[];
let answers: ((reply: string) => void)[];
/** Held back: answers come when the test says. */
let slow: boolean;
/** The conversations whose reading is held back until the test releases it. */
let heldReads: Set<string>;
let releases: Map<string, () => void>;

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  resetDevice();
  me = "p1";
  held = structuredClone(ENTRIES);
  listFails = false;
  entryFails = null;
  slow = false;
  chats = [];
  answers = [];
  heldReads = new Set();
  releases = new Map();
  stubServer();
  const desk = fetch;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const person = (init?.headers as Record<string, string> | undefined)?.["x-duomo-person"] ?? "";
    if (path === "/people") {
      const chosen = me && (person || null);
      return answer({ me: chosen ? { id: chosen, basis: "device" } : null, people: [{ id: "p1", name: "Alex" }, { id: "p2", name: "Sam" }], notifications: null });
    }
    if (path === "/ai/conversations") {
      if (listFails) return answer({ error: "Could not read the database." }, 500);
      return answer({ conversations: (held[person] ?? []).map(at) });
    }
    if (path.startsWith("/ai/conversations/")) {
      if (entryFails) return answer({ error: "No." }, entryFails);
      const id = path.split("/").at(-1)!;
      const found = (held[person] ?? []).find((entry) => entry.id === id);
      if (!found) return answer({ error: "Conversation not found." }, 404);
      if (init?.method === "DELETE") {
        held[person] = held[person]!.filter((entry) => entry.id !== id);
        return answer({ deleted: true });
      }
      const message = (position: number, role: string, content: string, hadProposals = false) => ({ position, role, content, toolCalls: [], hadProposals, createdAt: "" });
      if (heldReads.has(id)) await new Promise<void>((resolve) => releases.set(id, resolve));
      return answer({ ...at(found), messages: [message(0, "user", found.title), message(1, "assistant", `Answer of ${id}`, id === "c1")] });
    }
    if (path === "/ai/chat") {
      chats.push(JSON.parse(String(init?.body)));
      const reply = (text: string) => answer({ reply: text, toolCalls: [], conversationId: chats.at(-1)!.conversationId ?? "new" });
      if (!slow) return reply("Fine.");
      return new Promise<Response>((resolve) => answers.push((text) => resolve(reply(text))));
    }
    return desk(path, init);
  });
});

afterEach(() => {
  unmountDesk();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const find = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const button = (text: string) => [...document.querySelectorAll("button")].find((found) => found.textContent === text);
const entry = (title: string) => [...document.querySelectorAll<HTMLButtonElement>(".history-entry")].find((found) => found.textContent!.startsWith(title));
const press = (element: HTMLElement | undefined | null) => run(() => element!.click(), 20);
const openList = () => press(find("a.history-link"));

async function ask(text: string) {
  const field = find<HTMLTextAreaElement>(".composer textarea")!;
  await run(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await run(() => field.form!.requestSubmit(), 20);
}

/** A native, enabled button in the tab order: the browser turns Enter and Space on it into the click. */
function expectKeyboardButton(control: HTMLButtonElement) {
  expect(control.tagName).toBe("BUTTON");
  expect(control.disabled).toBe(false);
  expect(control.tabIndex).toBeGreaterThanOrEqual(0);
}

/** Focus, then the click that a key press makes of it. jsdom does not do that step itself. */
async function activate(control: HTMLElement | undefined | null) {
  control!.focus();
  expect(document.activeElement).toBe(control);
  await press(control);
}

async function remove(title: string) {
  await press(find(`.history-more[aria-label="Options for “${title}”"]`));
  await press(button("Delete"));
  // The dialog's button, after the menu has left.
  await press([...document.querySelectorAll<HTMLButtonElement>(".ui-dialog button")].find((found) => found.textContent === "Delete"));
}

describe("earlier conversations", () => {
  it("lists them by day and continues the chosen one, about its listing", async () => {
    await mountDesk("#/ask");
    await openList();
    expect(window.location.hash).toBe("#/ask/history");
    expect(find(".history h2")!.textContent).toBe("Today");
    expect(entry("Is the roof fine?")!.textContent).toContain("Home b · ");
    expect(find(".desk-link-ask")!.getAttribute("aria-current")).toBe("page");
    expect(find(".history-note")).not.toBeNull();

    await press(entry("Is the roof fine?"));
    expect(window.location.hash).toBe("#/ask");
    expect(find(".chat-log")!.textContent).toContain("Answer of c1");
    expect(find(".chat-former")!.textContent).toBe("This answer had a proposal. Ask again to get a new one.");
    expect(find(".chat-proposal")).toBeNull();

    await ask("And the cellar?");
    expect(chats[0]).toMatchObject({ conversationId: "c1", listingId: "b" });
    expect(chats[0]!.messages.map((message) => message.content)).toEqual(["Is the roof fine?", "Answer of c1", "And the cellar?"]);
  });

  it("takes all saved listings when the listing is gone, and both of a comparison", async () => {
    await mountDesk("#/ask/history");
    await press(entry("And the gone one?"));
    await ask("Still there?");
    expect(chats[0]).toMatchObject({ conversationId: "c2", listingId: null });
    expect(chats[0]!.listingIds).toBeUndefined();

    await openList();
    await press(entry("Which of the two?"));
    await ask("Why?");
    expect(chats[1]).toMatchObject({ conversationId: "c3", listingIds: ROWS.map((row) => row.id) });
  });

  it("does not fill in the picks on screen for a listing a comparison has lost", async () => {
    sessionStorage.setItem("duomo.picks", JSON.stringify(ROWS.map((row) => row.id)));
    held.p1 = [{ id: "c4", title: "One of them is gone?", scope: "compare", listings: [home("b"), home("gone")] }];
    await mountDesk("#/ask/history");
    await press(entry("One of them is gone?"));
    await ask("And now?");
    expect(chats[0]).toMatchObject({ conversationId: "c4", listingId: "b" });
    expect(chats[0]!.listingIds).toBeUndefined();
  });

  it("goes back to the conversation", async () => {
    await mountDesk("#/ask");
    await ask("Hello?");
    await openList();
    await run(() => window.history.back(), 40);
    expect(window.location.hash).toBe("#/ask");
    expect(find(".chat-log")!.textContent).toContain("Hello?");
  });

  it("drops an answer still under way when another one is opened", async () => {
    slow = true;
    await mountDesk("#/ask");
    await ask("Slow question?");
    await openList();
    await press(entry("Is the roof fine?"));
    await run(() => answers[0]!("Too late."), 20);
    expect(find(".chat-log")!.textContent).not.toContain("Too late.");
    expect(find(".chat-log")!.textContent).not.toContain("Slow question?");
    expect(find(".chat-waiting")).toBeNull();
  });

  it("keeps the open one when it is chosen while another is still being read", async () => {
    await mountDesk("#/ask/history");
    await press(entry("Is the roof fine?"));
    await openList();
    heldReads.add("c2");
    await press(entry("And the gone one?"));
    // Answered before the address has changed and taken the list away.
    await run(() => {
      entry("Is the roof fine?")!.click();
      releases.get("c2")!();
    }, 20);
    expect(window.location.hash).toBe("#/ask");
    expect(find(".chat-log")!.textContent).toContain("Answer of c1");
    expect(find(".chat-log")!.textContent).not.toContain("Answer of c2");
  });

  it("does not open an entry that is deleted while it is being read", async () => {
    heldReads.add("c1");
    await mountDesk("#/ask/history");
    await press(entry("Is the roof fine?"));
    await remove("Is the roof fine?");
    await run(() => releases.get("c1")!(), 20);
    expect(window.location.hash).toBe("#/ask/history");
    expect(entry("Is the roof fine?")).toBeUndefined();
    await press(find(".desk-link-ask"));
    expect(find(".chat-log")).toBeNull();
  });

  it("still opens the one being read when another is deleted", async () => {
    heldReads.add("c1");
    await mountDesk("#/ask/history");
    await press(entry("Is the roof fine?"));
    await remove("And the gone one?");
    await run(() => releases.get("c1")!(), 20);
    expect(window.location.hash).toBe("#/ask");
    expect(find(".chat-log")!.textContent).toContain("Answer of c1");
  });

  it("starts a new conversation when the open one is deleted", async () => {
    await mountDesk("#/ask/history");
    await press(entry("Is the roof fine?"));
    await openList();
    await remove("Is the roof fine?");
    expect(entry("Is the roof fine?")).toBeUndefined();
    expect(document.body.textContent).toContain("Conversation deleted");
    await press(find(".desk-link-ask"));
    expect(find(".chat-log")).toBeNull();
    await ask("Anew?");
    expect(chats[0]).toMatchObject({ conversationId: null });
  });

  it("offers to try again after a failed read, and says when there is none", async () => {
    listFails = true;
    await mountDesk("#/ask/history");
    expect(find(".load-failed")).not.toBeNull();
    listFails = false;
    held = {};
    await press(find<HTMLButtonElement>(".history .load-failed button"));
    expect(document.body.textContent).toContain("Conversations appear here after the first question.");
  });

  it("asks who this is, and shows nothing of the former person after a change", async () => {
    me = null;
    await mountDesk("#/ask/history");
    expect(document.body.textContent).toContain("Conversations are kept per person");
    expect(find(".history-entry")).toBeNull();
    me = "p1";
    await press(button("Alex"));
    expect(entry("Is the roof fine?")).toBeDefined();

    await run(() => (window.location.hash = "#/settings"), 20);
    await press(button("Sam"));
    await run(() => (window.location.hash = "#/ask/history"), 20);
    expect(entry("Sam's own question")).toBeDefined();
    expect(entry("Is the roof fine?")).toBeUndefined();
  });

  it("is operable by keyboard", async () => {
    await mountDesk("#/ask/history");
    const controls = [...document.querySelectorAll<HTMLButtonElement>(".history-entry, .history-more")];
    expect(controls).toHaveLength(6);
    for (const control of controls) expectKeyboardButton(control);

    await activate(find('.history-more[aria-label="Options for “Is the roof fine?”"]'));
    await activate(button("Delete"));
    const [keep, confirm] = [...document.querySelectorAll<HTMLButtonElement>(".ui-dialog button")];
    expect([keep!.textContent, confirm!.textContent]).toEqual(["Keep", "Delete"]);
    expectKeyboardButton(keep!);
    expectKeyboardButton(confirm!);
    await activate(keep);

    await activate(entry("Is the roof fine?"));
    expect(window.location.hash).toBe("#/ask");
    expect(find(".chat-log")!.textContent).toContain("Answer of c1");
  });

  it.each([
    ["en", ["Today", "Yesterday", "Last week", "March", "November 2024"]],
    ["de", ["Heute", "Gestern", "Letzte Woche", "März", "November 2024"]],
  ])("heads the groups by day and month (%s)", async (language, headings) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));
    localStorage.setItem("duomo.language", language);
    const days = ["2026-06-15", "2026-06-14", "2026-06-10", "2026-03-02", "2024-11-05"];
    held.p1 = days.map((day) => ({ id: day, title: day, scope: "portfolio", listings: [], updatedAt: `${day}T09:00:00Z` }));
    await mountDesk("#/ask/history");
    expect([...document.querySelectorAll(".history h2")].map((heading) => heading.textContent)).toEqual(headings);
  });

  it("offers to try again when the chosen one cannot be read", async () => {
    await mountDesk("#/ask/history");
    entryFails = 500;
    await press(entry("Is the roof fine?"));
    expect(window.location.hash).toBe("#/ask/history");
    expect(document.body.textContent).toContain("The conversation could not be opened.");
    entryFails = null;
    await press(button("Retry"));
    expect(window.location.hash).toBe("#/ask");
    expect(find(".chat-log")!.textContent).toContain("Answer of c1");
  });

  it("drops an entry that was deleted elsewhere", async () => {
    await mountDesk("#/ask/history");
    held.p1 = held.p1!.filter((found) => found.id !== "c1");
    await press(entry("Is the roof fine?"));
    expect(entry("Is the roof fine?")).toBeUndefined();
    expect(document.body.textContent).toContain("The conversation could not be opened.");
    expect(button("Retry")).toBeUndefined();

    // Already gone is what a deletion asks for.
    held.p1 = [];
    await remove("And the gone one?");
    expect(entry("And the gone one?")).toBeUndefined();
    expect(document.body.textContent).toContain("Conversation deleted");
  });

  it("keeps the entry when the deletion fails or is called off", async () => {
    await mountDesk("#/ask/history");
    await press(find('.history-more[aria-label="Options for “Is the roof fine?”"]'));
    await press(button("Delete"));
    await press(button("Keep"));
    expect(entry("Is the roof fine?")).toBeDefined();

    await press(find('.history-more[aria-label="Options for “Is the roof fine?”"]'));
    await press(button("Delete"));
    await run(() => document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })), 20);
    expect(find('.ui-dialog[data-state="open"]')).toBeNull();
    expect(entry("Is the roof fine?")).toBeDefined();

    entryFails = 500;
    await remove("Is the roof fine?");
    expect(entry("Is the roof fine?")).toBeDefined();
    entryFails = null;
    await press(button("Retry"));
    expect(entry("Is the roof fine?")).toBeUndefined();
  });
});
