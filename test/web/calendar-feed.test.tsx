/**
 * @vitest-environment jsdom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalendarFeed } from "../../web/src/CalendarFeed";

let root: Root;
let host: HTMLDivElement;
let requests: string[];
let enabled: boolean;

const button = (name: string) => [...document.querySelectorAll("button")].find((item) => item.textContent === name);
const press = (name: string) => act(async () => button(name)?.click());

beforeEach(async () => {
  localStorage.clear();
  requests = [];
  enabled = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      requests.push(`${method} ${path}`);
      if (method !== "GET") enabled = method === "POST";
      return new Response(JSON.stringify(method === "POST" ? { path: "/calendar/abc.ics" } : { enabled }));
    }),
  );
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<CalendarFeed token="t" />));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("the calendar card", () => {
  it("creates the address, shows it in full, and asks before turning it off", async () => {
    expect(host.textContent).toContain("Calendar feed is off");
    expect(host.textContent).toContain("Anyone with the address can read");
    await press("Create the address");
    expect(host.querySelector(".code-box")?.textContent).toBe(`${window.location.origin}/calendar/abc.ics`);
    expect(button("Copy the address")).toBeDefined();

    await press("Turn off");
    expect(requests).not.toContain("DELETE /events/feed");
    const confirm = [...document.querySelectorAll('[role="dialog"] button')].find((item) => item.textContent === "Turn off");
    await act(async () => (confirm as HTMLButtonElement).click());
    expect(requests).toContain("DELETE /events/feed");
    expect(host.textContent).toContain("Calendar feed is off");
    expect(host.querySelector(".code-box")).toBeNull();
  });
});
