/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PeopleResponse } from "../../web/src/api";
import { t } from "../../web/src/i18n";
import { PeopleSettings } from "../../web/src/People";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let sent: [string, string, unknown][];

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function mount(mine: Partial<PeopleResponse["people"][number]>) {
  const data: PeopleResponse = {
    people: [
      { id: "p1", name: "Ada", login: null, notifications: false, ...mine },
      { id: "p2", name: "Ben", login: null, notifications: true },
    ],
    me: { id: "p1", basis: "device" },
    proxyLogin: null,
  };
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root.render(<PeopleSettings token="test-token" data={data} onChanged={async () => {}} />);
  });
}

const click = (element: Element | null | undefined) =>
  act(async () => {
    if (!element) throw new Error("Nothing to click");
    (element as HTMLElement).click();
    await settle();
  });

const toggle = () => host.querySelector<HTMLInputElement>('input[role="switch"]');

beforeEach(() => {
  sent = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      sent.push([init?.method ?? "GET", path, init?.body ? JSON.parse(init.body as string) : null]);
      return new Response("{}", { status: 200 });
    }),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("phone notifications in Settings", () => {
  it("says how to turn them on when the server has no NTFY_URL", async () => {
    await mount({ ntfyUrl: null, ntfyTopic: null });
    expect(host.textContent).toContain(t("notify.off"));
    expect(toggle()).toBeNull();
  });

  it("switches them on for the current person", async () => {
    await mount({ ntfyUrl: "https://ntfy.example.test", ntfyTopic: null });
    expect(toggle()!.checked).toBe(false);
    await click(toggle());
    expect(sent).toContainEqual(["PATCH", "/people/p1", { notifications: true }]);
  });

  it("shows the topic to subscribe to and sends a test", async () => {
    await mount({ notifications: true, ntfyUrl: "https://ntfy.example.test", ntfyTopic: "duomo-abc" });
    expect(toggle()!.checked).toBe(true);
    expect(host.textContent).toContain("duomo-abc");
    expect(host.textContent).toContain("https://ntfy.example.test");
    await click([...host.querySelectorAll("button")].find((button) => button.textContent === t("notify.test")));
    expect(sent).toContainEqual(["POST", "/people/me/notify-test", null]);
  });
});
