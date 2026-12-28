/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { encode } from "uqr";
import type * as Uqr from "uqr";
import { PAIR_CODE_TTL_MS } from "../../src/auth/pair-code.js";
import { ConnectPhone, pairLink } from "../../web/src/ConnectPhone";
import { PhoneAndBrowser } from "../../web/src/PhoneAndBrowser";
import { DeskToken } from "../../web/src/StoredImage";
import { mount, step } from "./ui-mount";

const CODE = "A-fixed_code";

vi.mock("uqr", async (original) => {
  const real = await original<typeof Uqr>();
  return { ...real, encode: vi.fn(real.encode) };
});

const calls: { path: string; method?: string }[] = [];
let failing = false;

function server() {
  calls.length = 0;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    calls.push({ path, method: init?.method });
    if (failing) return Response.json({ error: "Could not reach the server." }, { status: 500 });
    return Response.json({ code: CODE, expiresAt: "2026-10-01T09:05:00.000Z" });
  });
}

const button = (name: string) => [...document.querySelectorAll("button")].find((held) => held.textContent === name);
const dialog = () => document.querySelector('[role="dialog"]');
const code = () => document.querySelector("svg.pair-qr");
/** What the last drawn QR code says. */
const content = () => vi.mocked(encode).mock.lastCall?.[0];
const origin = () => encodeURIComponent(window.location.origin);

async function open(mode: "token" | "proxy") {
  server();
  await mount(
    <DeskToken.Provider value={mode === "token" ? "secret-token" : ""}>
      <ConnectPhone mode={mode} />
    </DeskToken.Provider>,
  );
  await step(() => button("Connect a phone")?.click());
}

afterEach(() => {
  failing = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.mocked(encode).mockClear();
});

describe("connecting a phone", () => {
  it("writes the address percent-encoded into the link", () => {
    expect(pairLink("https://desk.example:8443")).toBe("duomogrid://pair?server=https%3A%2F%2Fdesk.example%3A8443");
  });

  it("shows a code with the one-time code and no token in token mode", async () => {
    await open("token");
    expect(calls).toEqual([{ path: "/auth/pair-code", method: "POST" }]);
    expect(content()).toBe(`duomogrid://pair?server=${origin()}&code=${CODE}`);
    expect(content()).not.toContain("secret-token");
    expect(code()?.getAttribute("aria-label")).toBe("QR code that connects a phone to this server");
    expect(dialog()?.textContent).toContain("Scan it in the DuomoGrid app.");
    expect(dialog()?.textContent).toContain("works once and for five minutes");
    expect(dialog()?.querySelector("pre")?.textContent).toBe(window.location.origin);
  });

  it("holds only the address behind a sign-in proxy, and asks for no code", async () => {
    await open("proxy");
    expect(calls).toEqual([]);
    expect(content()).toBe(`duomogrid://pair?server=${origin()}`);
    expect(code()).not.toBeNull();
    expect(dialog()?.textContent).not.toContain("five minutes");
  });

  it("offers a new code once the old one has expired", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    await open("token");
    expect(button("New code")).toBeUndefined();
    await act(async () => void vi.advanceTimersByTime(PAIR_CODE_TTL_MS - 2000));
    expect(code()).not.toBeNull();
    await act(async () => void vi.advanceTimersByTime(3000));
    expect(code()).toBeNull();
    await step(() => button("New code")?.click());
    expect(calls).toHaveLength(2);
    expect(code()).not.toBeNull();
  });

  it("says that a request failed and tries again", async () => {
    failing = true;
    await open("token");
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain("Could not reach the server.");
    expect(code()).toBeNull();
    failing = false;
    await step(() => button("Try again")?.click());
    expect(code()).not.toBeNull();
  });

  it("makes a new code each time the dialog opens", async () => {
    await open("token");
    await step(() => document.querySelector<HTMLButtonElement>(".ui-close")?.click());
    await step(() => button("Connect a phone")?.click());
    expect(calls).toHaveLength(2);
  });

  it("shows no code when the desk is not open over https", async () => {
    server();
    vi.stubGlobal("location", { protocol: "http:", hostname: "192.168.1.20", origin: "http://192.168.1.20:3000", hash: "", pathname: "/", search: "" });
    await mount(<ConnectPhone mode="token" />);
    await step(() => button("Connect a phone")?.click());
    expect(dialog()?.textContent).toContain("The apps need an https address.");
    expect(code()).toBeNull();
    expect(calls).toEqual([]);
  });

  it("keeps the button inside an app, so one phone can connect another", async () => {
    vi.stubGlobal("duomoApp", {});
    vi.stubGlobal("webkit", { messageHandlers: { duomoApp: {} } });
    await mount(<PhoneAndBrowser mode="token" />);
    expect(button("Connect a phone")).toBeDefined();
  });
});
