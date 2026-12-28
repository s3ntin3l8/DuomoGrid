/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useConversation, type Conversation } from "../../web/src/Chat";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ID = "11111111-1111-4111-8111-111111111111";
let root: Root;
let chat: Conversation;
let sent: (string | null)[];
let status: number;

function Probe() {
  chat = useConversation();
  return null;
}

beforeEach(async () => {
  sent = [];
  status = 200;
  localStorage.setItem("duomo.person", "ada");
  vi.stubGlobal("fetch", async (_path: string, init?: RequestInit) => {
    sent.push((JSON.parse(String(init?.body)) as { conversationId: string | null }).conversationId);
    return new Response(JSON.stringify(status === 200 ? { reply: "Yes.", toolCalls: [], conversationId: ID } : { error: "Conversation not found." }), { status });
  });
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Probe />));
});

afterEach(() => {
  act(() => root.unmount());
  localStorage.clear();
  vi.unstubAllGlobals();
});

const ask = () => act(() => chat.submit("tok", "Is it dear?", { kind: "portfolio", listingId: null }));

describe("the saved conversation", () => {
  it("is continued until a new one is started", async () => {
    await ask();
    await ask();
    await act(async () => chat.clear());
    await ask();
    expect(sent).toEqual([null, ID, null]);
  });

  it("is dropped when the person on this device changes", async () => {
    await ask();
    localStorage.setItem("duomo.person", "bea");
    await ask();
    expect(sent).toEqual([null, null]);
  });

  it("is dropped when the server no longer has it", async () => {
    await ask();
    status = 404;
    await ask();
    status = 200;
    await ask();
    expect(sent).toEqual([null, ID, null]);
  });
});
