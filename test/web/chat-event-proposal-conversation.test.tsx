/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type * as Api from "../../web/src/api";
import type { DeskListing } from "../../web/src/api";
import { ChatLog, useConversation, type Conversation } from "../../web/src/Chat";
import { DeskProposals, type ProposalDesk } from "../../web/src/ChatProposal";
import { Toaster } from "../../web/src/ui/Toast";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../../web/src/api", async (original) => ({
  ...(await original<typeof Api>()),
  sendChatMessage: vi.fn(async () => ({
    reply: "Two proposals.",
    toolCalls: [],
    proposals: [
      { id: "p1", listingId: "a", title: "Home a", fields: [{ field: "rooms", before: 3, after: 4, source: "user", note: "" }], changes: { rooms: 4 } },
    ],
    eventProposals: [
      {
        id: "p2",
        listingId: "a",
        title: "Home a",
        eventId: null,
        before: null,
        after: { kind: "viewing", title: null, startsAt: "2099-05-04", allDay: true, durationMinutes: null, note: "" },
        source: "user",
        note: "",
      },
    ],
  })),
}));

let chat: Conversation;

function Harness({ desk }: { desk: ProposalDesk }) {
  chat = useConversation();
  return (
    <DeskProposals.Provider value={desk}>
      <ChatLog chat={chat} />
      <Toaster />
    </DeskProposals.Provider>
  );
}

const run = (work: () => void) =>
  act(async () => {
    work();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });

describe("the cards of a conversation", () => {
  it("shows the listing changes before the viewing, and keeps neither once it is cleared", async () => {
    const row = { id: "a", events: [], listing: { title: "Home a", offer: "buy", rooms: 3 } } as unknown as DeskListing;
    const desk: ProposalDesk = { rows: [row], states: [], save: vi.fn(), read: vi.fn(), events: vi.fn(), checklist: vi.fn() };
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    await run(() => root.render(<Harness desk={desk} />));
    await run(() => void chat.submit("token", "Plan a viewing", { kind: "listing", listingId: "a" }));
    expect([...document.querySelectorAll(".chat-proposal h3")].map((heading) => heading.textContent)).toEqual([
      "Proposed changes to Home a",
      "Proposed viewing for Home a",
    ]);
    await run(() => chat.clear());
    expect(document.querySelector(".chat-proposal")).toBeNull();
    act(() => root.unmount());
  });
});
