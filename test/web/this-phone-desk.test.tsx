/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveLanguage } from "../../web/src/i18n";
import { mountDesk, resetDevice, run, stubServer, unmountDesk } from "./desk-mount";

let messages: string[];

const card = () => document.getElementById("settings-this-phone");
const rows = () => [...(card()?.querySelectorAll(".settings-row") ?? [])].map((row) => [row.querySelector("strong")?.textContent, row.querySelector(".meta")?.textContent]);
const button = (label: string) => [...document.querySelectorAll("button")].find((found) => found.textContent === label);
const forget = () => button("Forget the token on this device");

const answer = (detail: unknown) => run(() => window.dispatchEvent(new CustomEvent("duomo:app", { detail })));
const FIRST = { platform: "android", version: "0.2.1", server: "https://duomogrid.example.org", waiting: 0 };

const ALEX = { me: { id: "p1", basis: "device" }, people: [{ id: "p1", name: "Alex", login: null }], proxyLogin: null };
const NOBODY = { me: null, people: [], proxyLogin: null };

/** The shared stub, with a household of the server's shape. */
function serve(household: unknown) {
  stubServer();
  const served = globalThis.fetch;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) =>
    path === "/people" ? new Response(JSON.stringify(household)) : served(path, init),
  );
}

const listener = { postMessage: (message: string) => void messages.push(message) };

beforeEach(() => {
  resetDevice();
  messages = [];
  serve(ALEX);
});

afterEach(() => {
  unmountDesk();
  delete window.duomoApp;
  delete window.webkit;
  vi.unstubAllGlobals();
  saveLanguage("en");
});

describe("the desk inside an app", () => {
  // First in the file: the app has not answered anything yet.
  it("leaves out what the app has not reported", async () => {
    window.duomoApp = listener;
    await mountDesk("#/settings");
    expect(rows()).toEqual([["Used by", "Alex"]]);
    expect(button("Change connection")).toBeDefined();
  });

  it("shows what the app reports, first in the list, and follows a later report", async () => {
    window.duomoApp = listener;
    await mountDesk("#/settings/this-phone");
    await answer(FIRST);
    expect(document.querySelector(".settings-nav a")?.getAttribute("href")).toBe("#/settings/this-phone");
    expect(document.querySelector(".settings-card")).toBe(card());
    expect(rows()).toEqual([
      ["Server", "duomogrid.example.org"],
      ["Used by", "Alex"],
      ["Waiting to be sent", "Nothing is waiting"],
      ["App version", "0.2.1"],
    ]);
    expect(card()?.querySelector('a[href="#/settings/people"]')?.textContent).toBe("Change");
    expect(forget()).toBeUndefined();

    await answer({ ...FIRST, waiting: 3 });
    expect(rows()[2]).toEqual(["Waiting to be sent", "3"]);
  });

  it("ignores an answer of the wrong shape", async () => {
    window.duomoApp = listener;
    await mountDesk("#/settings");
    await answer(FIRST);
    const expected = rows();
    expect(expected).toHaveLength(4);
    // The platform is on no row, so its case also changes the count.
    for (const wrong of [null, "0.3", { ...FIRST, platform: "web", waiting: 5 }, { ...FIRST, waiting: "2" }, { ...FIRST, server: "nowhere" }, { ...FIRST, version: 3 }]) {
      await answer(wrong);
      expect(rows()).toEqual(expected);
    }
  });

  it("asks for another connection, through the iOS handler too", async () => {
    window.webkit = { messageHandlers: { duomoApp: listener } };
    await mountDesk("#/settings");
    await act(async () => button("Change connection")?.click());
    expect(messages).toEqual(['{"type":"ready"}', '{"type":"changeConnection"}']);
  });

  it("says nobody is chosen, in German", async () => {
    window.duomoApp = listener;
    saveLanguage("de");
    serve(NOBODY);
    await mountDesk("#/settings");
    expect(card()?.querySelector("h2")?.textContent).toBe("Dieses Handy");
    expect(card()?.textContent).toContain("Noch niemand ausgewählt");
    expect(button("Verbindung ändern")).toBeDefined();
  });

  it("reports the sign-in card and then the desk, each once", async () => {
    window.duomoApp = listener;
    localStorage.removeItem("duomo.token");
    await mountDesk("#/");
    expect(messages).toEqual(['{"type":"gate"}']);
    const input = document.querySelector<HTMLInputElement>('input[name="token"]')!;
    input.value = "test-token";
    await run(() => input.form!.requestSubmit(), 30);
    expect(messages).toEqual(['{"type":"gate"}', '{"type":"ready"}']);
  });
});

describe("the desk in a browser", () => {
  it("has no card, sends nothing and keeps the token button", async () => {
    await mountDesk("#/settings");
    await answer(FIRST);
    expect(card()).toBeNull();
    expect(document.querySelector('a[href="#/settings/this-phone"]')).toBeNull();
    expect(forget()).toBeDefined();
    expect(messages).toEqual([]);
  });
});
