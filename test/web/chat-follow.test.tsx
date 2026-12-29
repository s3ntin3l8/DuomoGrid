/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AiSettingsPublic, ChecklistItem, ChecklistProposal, DeskListing } from "../../web/src/api";
import { AskPanel } from "../../web/src/AskPanel";
import { ChatPanel, useConversation } from "../../web/src/Chat";
import { DeskProposals, type ProposalDesk } from "../../web/src/ChatProposal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const observed = new Map<Element, () => void>();

beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  vi.stubGlobal("ResizeObserver", class {
    private targets = new Set<Element>();
    constructor(private callback: () => void) {}
    observe(target: Element) {
      this.targets.add(target);
      observed.set(target, this.callback);
    }
    unobserve(target: Element) {
      this.targets.delete(target);
      observed.delete(target);
    }
    disconnect() {
      for (const target of this.targets) this.unobserve(target);
    }
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const noop = () => {};
const field = () => document.querySelector("textarea")!;
const listing = (id: string) => ({ id, listing: { title: "Home", offer: "buy" } }) as DeskListing;
const page = (active: DeskListing | null = null) =>
  <ChatPanel token="tok" active={active} aiConfigured onOpenAiSettings={noop} />;

/** jsdom has no layout or clamping. Provide the dimensions used by the real scroll tracker. */
function scrollBox(element: HTMLElement, height: () => number) {
  let top = 0;
  vi.spyOn(element, "clientHeight", "get").mockReturnValue(300);
  vi.spyOn(element, "scrollHeight", "get").mockImplementation(height);
  vi.spyOn(element, "scrollTop", "get").mockImplementation(() => top);
  vi.spyOn(element, "scrollTop", "set").mockImplementation((next) => {
    top = Math.max(0, Math.min(next, height() - element.clientHeight));
  });
  const events = element === document.documentElement ? document : element;
  return (next: number) => {
    element.scrollTop = next;
    events.dispatchEvent(new Event("scroll"));
  };
}

function resizeContent(content: Element | null, excluding?: Element) {
  expect(content).not.toBeNull();
  const notified = [...observed].filter(([target]) => target !== excluding && target.contains(content));
  expect(notified.length).toBeGreaterThan(0);
  for (const callback of new Set(notified.map(([, callback]) => callback))) callback();
}

it("resizes the question field when the listing placeholder replaces the portfolio placeholder", async () => {
  localStorage.setItem("duomo.language", "de");
  vi.spyOn(HTMLTextAreaElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLTextAreaElement) {
    return this.placeholder === "Frage zu allen gespeicherten Angeboten…" ? 68 : 44;
  });
  await act(async () => root.render(page()));
  expect(field().placeholder).toBe("Frage zu allen gespeicherten Angeboten…");
  expect(field().style.height).toBe("68px");

  await act(async () => root.render(page(listing("a"))));
  expect(field().placeholder).toBe("Frage zu diesem Angebot");
  expect(field().style.height).toBe("44px");
});

const settings: AiSettingsPublic = {
  configured: true, model: "test", provider: "openai", baseUrl: "",
  autoExtractOnSave: false, hasApiKey: false, apiKeyPreview: null,
};

function Panel({ active }: { active: DeskListing | null }) {
  const chat = useConversation();
  return (
    <AskPanel
      chat={chat} open token="tok" active={active} compared={[]} settings={settings} settingsFailure={null}
      onRetrySettings={noop} onClose={noop} returnFocus={{ current: null }}
    />
  );
}

it.each([
  { before: 300, readAt: 0, after: 320 },
  { before: 450, readAt: 150, after: 320 },
  { before: 450, readAt: 40, after: 40 },
])("follows a late checklist in AskPanel from $readAt of a $before px log to $after", async ({ before, readAt, after }) => {
  const active = listing(crypto.randomUUID());
  let finish!: (items: ChecklistItem[]) => void;
  const load = () => new Promise<ChecklistItem[]>((resolve) => { finish = resolve; });
  const desk: ProposalDesk = {
    rows: [active], states: [], save: vi.fn(), read: vi.fn(), events: vi.fn(),
    checklist: () => ({ load, batch: vi.fn() }),
  };
  const proposal: ChecklistProposal = {
    id: "proposal", listingId: active.id, title: "Home", answers: [],
    add: [{ text: "Check the lift", state: "open", note: "", source: "user", sourceNote: "" }],
  };
  vi.stubGlobal("fetch", async () =>
    new Response(JSON.stringify({ reply: "A few checks for the viewing.", toolCalls: [], checklistProposals: [proposal] })),
  );

  await act(async () => root.render(<DeskProposals.Provider value={desk}><Panel active={active} /></DeskProposals.Provider>));
  const body = document.querySelector<HTMLDivElement>(".ask-body")!;
  const rows = () => body.querySelector(".chat-proposal li");
  const scroll = scrollBox(body, () => rows() ? 620 : before);
  await act(async () => body.querySelector<HTMLButtonElement>(".chat-suggestion")!.click());
  expect(rows()).toBeNull();
  expect(body.scrollTop).toBe(before - body.clientHeight);
  scroll(readAt);

  await act(async () => finish([]));
  expect(rows()?.textContent).toContain("Check the lift");
  expect([...body.querySelectorAll("button")].find((button) => button.textContent === "Apply")?.disabled).toBe(false);
  // A queued scroll notification may arrive before the observer sees the new rows.
  body.dispatchEvent(new Event("scroll"));
  resizeContent(rows(), body);
  expect(body.scrollTop).toBe(after);
});

it("keeps a reader's place when AskPanel switches from a dialog to a sidebar", async () => {
  const beside = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", (query: string) => query === "(min-width: 1200px)" ? beside : null);
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ reply: "Here is what I found.", toolCalls: [] })));
  const body = () => document.querySelector<HTMLDivElement>(".ask-body")!;
  await act(async () => root.render(<Panel active={null} />));
  const dialogBody = body();
  const scroll = scrollBox(dialogBody, () => 600);
  await act(async () => dialogBody.querySelector<HTMLButtonElement>(".chat-suggestion")!.click());
  scroll(120);

  await act(async () => {
    beside.matches = true;
    beside.dispatchEvent(new Event("change"));
  });
  expect(body()).not.toBe(dialogBody);
  expect(body().scrollTop).toBe(120);
});

it("keeps a reader's place in ChatPanel when a window resize grows the field", async () => {
  let fieldHeight = 44;
  vi.spyOn(HTMLTextAreaElement.prototype, "scrollHeight", "get").mockImplementation(() => fieldHeight);
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ reply: "Here is what I found.", toolCalls: [] })));
  await act(async () => root.render(page()));
  const documentScroll = document.documentElement;
  const scroll = scrollBox(documentScroll, () => 600 + Number.parseInt(field().style.height, 10));
  await act(async () => host.querySelector<HTMLButtonElement>(".chat-suggestion")!.click());
  expect(documentScroll.scrollTop).toBe(344);
  scroll(120);

  fieldHeight = 68;
  window.dispatchEvent(new Event("resize"));
  resizeContent(field());
  expect(field().style.height).toBe("68px");
  expect(documentScroll.scrollTop).toBe(120);

  scroll(368);
  fieldHeight = 92;
  window.dispatchEvent(new Event("resize"));
  resizeContent(field());
  expect(documentScroll.scrollTop).toBe(392);
});
