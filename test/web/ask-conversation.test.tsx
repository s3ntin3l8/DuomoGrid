/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatPanel } from "../../web/src/Chat";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let chats: { messages: { content: string }[] }[];
/** One entry per request: answers it, or fails it. */
let pending: { answer: (text: string) => void; fail: () => void }[];

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

beforeEach(async () => {
  chats = [];
  pending = [];
  vi.stubGlobal("fetch", (_path: string, init?: RequestInit) => {
    chats.push(JSON.parse(String(init?.body)));
    return new Promise<Response>((resolve) => {
      pending.push({
        answer: (reply) => resolve(new Response(JSON.stringify({ reply, toolCalls: [] }))),
        fail: () => resolve(new Response(JSON.stringify({ error: "The model is away." }), { status: 502 })),
      });
    });
  });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () =>
    root.render(<ChatPanel token="tok" active={null} aiConfigured onOpenAiSettings={vi.fn()} />),
  );
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const step = (work: () => void) =>
  act(async () => {
    work();
    await settle();
  });

const button = (label: string) => [...host.querySelectorAll("button")].find((found) => found.textContent === label);

/** Types into the question field and sends the form. */
async function ask(text: string) {
  const field = host.querySelector<HTMLTextAreaElement>(".composer textarea")!;
  await step(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await step(() => host.querySelector("form")!.requestSubmit());
}

describe("the conversation", () => {
  it.each([
    ["an answer", "answer"],
    ["a failure", "fail"],
  ] as const)("drops %s to a question that was cleared", async (_name, outcome) => {
    await ask("First?");
    await step(() => pending[0]!.answer("Yes."));
    await ask("Second?");
    // Clear waits for the answer, so it is pressed as a disabled button would not be: through React's handler.
    const clear = host.querySelector<HTMLButtonElement>(".assistant-new")!;
    const handler = Object.entries(clear).find(([key]) => key.startsWith("__reactProps"))![1] as { onClick: () => void };
    await step(() => handler.onClick());
    await step(() => (outcome === "answer" ? pending[1]!.answer("Late.") : pending[1]!.fail()));
    expect(host.querySelector(".chat-log")).toBeNull();
    expect(host.textContent).not.toContain("The model is away.");
  });

  it("asks a failed question again in its place", async () => {
    await ask("Is it dear?");
    await step(() => pending[0]!.fail());
    expect(host.textContent).toContain("The model is away.");
    await step(() => button("Try again")!.click());
    await step(() => pending[1]!.answer("No."));
    expect(chats[1]!.messages.map((message) => message.content)).toEqual(["Is it dear?"]);
    expect(host.textContent).toContain("No.");
  });
});
