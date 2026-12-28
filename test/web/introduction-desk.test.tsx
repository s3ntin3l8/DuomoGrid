/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveLanguage } from "../../web/src/i18n";
import { mountDesk, resetDevice, run, stubServer, unexposed, unmountDesk } from "./desk-mount";

type Household = { me: { id: string; basis: string } | null; people: { id: string; name: string; login: null }[]; proxyLogin: null };

let household: Household;

/** The shared stub, with a household that knows whom the device names and takes new names but "Alex". */
function serve() {
  stubServer();
  const served = globalThis.fetch;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    if (path !== "/people") return served(path, init);
    if (init?.method === "POST") {
      const { name } = JSON.parse(String(init.body)) as { name: string };
      if (name === "Alex") return new Response(JSON.stringify({ error: "This name is taken." }), { status: 409 });
      const person = { id: "p2", name, login: null };
      household.people.push(person);
      return new Response(JSON.stringify(person), { status: 201 });
    }
    const id = (init?.headers as Record<string, string> | undefined)?.["x-duomo-person"];
    const me = household.me ?? (household.people.some((person) => person.id === id) ? { id: id!, basis: "device" } : null);
    return new Response(JSON.stringify({ ...household, me }));
  });
}

const listener = { postMessage: () => {} };

const intro = () => document.querySelector<HTMLElement>(".intro");
const title = () => intro()?.querySelector("h1")?.textContent ?? null;
const button = (label: string) => [...(intro() ?? document).querySelectorAll("button")].find((found) => found.textContent === label);
const press = (label: string) => run(() => button(label)!.click(), 30);
const back = () => run(() => window.history.back(), 60);
const escape = () => run(() => document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })), 30);

async function type(value: string) {
  const input = intro()!.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** A new start of the desk on the same phone. */
async function restart(hash = "#/") {
  unmountDesk();
  await mountDesk(hash);
}

beforeEach(() => {
  resetDevice();
  localStorage.removeItem("duomo.person");
  household = { me: null, people: [{ id: "p1", name: "Alex", login: null }], proxyLogin: null };
  window.duomoApp = listener;
  serve();
});

afterEach(() => {
  unmountDesk();
  delete window.duomoApp;
  delete window.webkit;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  saveLanguage("en");
});

describe("the introduction of the apps", () => {
  it("shows both steps on a first start, and nothing on the next", async () => {
    await mountDesk("#/");
    expect(title()).toBe("Who is using this phone?");
    expect(document.activeElement).toBe(intro()!.querySelector("h1"));
    expect(intro()!.closest('[role="dialog"]')).not.toBeNull();
    expect(unexposed(document.querySelector(".sl-row")!)).toBe(true);
    expect(button("Continue")!.disabled).toBe(true);

    await press("Alex");
    expect(localStorage.getItem("duomo.person")).toBe("p1");
    expect(button("Alex")!.getAttribute("aria-pressed")).toBe("true");
    await press("Continue");
    expect(title()).toBe("Save your first listing");
    expect(document.activeElement).toBe(intro()!.querySelector("h1"));
    expect(intro()!.querySelectorAll("ol li")).toHaveLength(3);
    expect(intro()!.textContent).not.toContain("More");

    await press("Open my shortlist");
    expect(intro()).toBeNull();
    expect(localStorage.getItem("duomo.introduced")).not.toBeNull();
    await restart();
    expect(intro()).toBeNull();
  });

  it("shows only the second step to a known person, on iOS with its hint", async () => {
    localStorage.setItem("duomo.person", "p1");
    delete window.duomoApp;
    window.webkit = { messageHandlers: { duomoApp: listener } };
    await mountDesk("#/");
    expect(title()).toBe("Save your first listing");
    expect(intro()!.querySelector(".intro-dots")).toBeNull();
    expect(intro()!.textContent).toContain("It may be under “More” the first time.");
  });

  it("shows nothing in a browser", async () => {
    delete window.duomoApp;
    await mountDesk("#/");
    expect(intro()).toBeNull();
  });

  it("leaves it for the next start after a start at a listing", async () => {
    await mountDesk("#/listing/a");
    expect(intro()).toBeNull();
    await run(() => (window.location.hash = "#/"), 30);
    expect(intro()).toBeNull();
    await restart();
    expect(intro()).not.toBeNull();
  });

  it("adds a name, after showing why another was refused", async () => {
    await mountDesk("#/");
    await type("Alex");
    await press("Continue");
    expect(intro()!.querySelector(".ui-field-error")?.textContent).toBe("This name is taken.");
    expect(title()).toBe("Who is using this phone?");
    await type("Kim");
    await press("Continue");
    expect(localStorage.getItem("duomo.person")).toBe("p2");
    expect(title()).toBe("Save your first listing");
  });

  it("keeps the question above the list closed after Skip, until the next start", async () => {
    await mountDesk("#/");
    await press("Skip");
    await press("Open my shortlist");
    expect(document.querySelector(".person-bar")).toBeNull();
    await restart();
    expect(document.querySelector(".person-bar")).not.toBeNull();
  });

  it("goes one step back with the phone's button, and closes from the first", async () => {
    await mountDesk("#/");
    await press("Skip");
    await back();
    expect(title()).toBe("Who is using this phone?");
    expect(localStorage.getItem("duomo.introduced")).toBeNull();
    await back();
    expect(intro()).toBeNull();
    expect(localStorage.getItem("duomo.introduced")).not.toBeNull();
  });

  it("does the same with Escape", async () => {
    await mountDesk("#/");
    await press("Skip");
    await escape();
    expect(title()).toBe("Who is using this phone?");
    await escape();
    expect(intro()).toBeNull();
  });

  it("does not block the desk when the storage fails", async () => {
    const get = Storage.prototype.getItem;
    const set = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key) {
      if (key === "duomo.introduced") throw new Error("blocked");
      return get.call(this, key);
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key === "duomo.introduced") throw new Error("blocked");
      set.call(this, key, value);
    });
    await mountDesk("#/");
    await press("Skip");
    await press("Open my shortlist");
    expect(intro()).toBeNull();
    expect(document.querySelector(".sl-row")).not.toBeNull();
  });

  it("opens again from the card, with the current person chosen, and leads to the shortlist", async () => {
    localStorage.setItem("duomo.person", "p1");
    localStorage.setItem("duomo.introduced", "1");
    saveLanguage("de");
    await mountDesk("#/settings/this-phone");
    expect(intro()).toBeNull();
    await press("Einführung erneut zeigen");
    expect(title()).toBe("Wer nutzt dieses Handy?");
    expect(button("Alex")!.getAttribute("aria-pressed")).toBe("true");
    await press("Weiter");
    await run(() => button("Zur Merkliste")!.click(), 80);
    expect(intro()).toBeNull();
    expect(window.location.hash).toBe("#/");
  });

  it("asks only for a new name while the household has none", async () => {
    household.people = [];
    await mountDesk("#/");
    expect(intro()!.querySelector('[role="group"]')).toBeNull();
    expect(intro()!.querySelector("label")!.textContent).toBe("Add a name");
  });

  it("has nothing to choose when the sign-in names the person", async () => {
    household.me = { id: "p1", basis: "login" };
    localStorage.setItem("duomo.introduced", "1");
    await mountDesk("#/settings/this-phone");
    await press("Show the introduction again");
    expect(intro()!.textContent).toContain("Alex");
    expect(intro()!.querySelector("input")).toBeNull();
    expect(button("Skip")).toBeUndefined();
    await press("Continue");
    expect(title()).toBe("Save your first listing");
  });

  it("says why a name could not be remembered, and leaves it unchosen", async () => {
    const set = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key === "duomo.person") throw new Error("The storage is full.");
      set.call(this, key, value);
    });
    await mountDesk("#/");
    await press("Alex");
    expect(intro()!.querySelector(".ui-field-error")?.textContent).toBe("The storage is full.");
    expect(button("Alex")!.getAttribute("aria-pressed")).toBe("false");
  });

  it("adds a name once when the form is sent again while it waits", async () => {
    const served = globalThis.fetch;
    let posts = 0;
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
      if (path === "/people" && init?.method === "POST") {
        posts += 1;
        await held;
      }
      return served(path, init);
    });
    await mountDesk("#/");
    await type("Kim");
    const send = () => run(() => intro()!.querySelector("form")!.requestSubmit(), 30);
    await send();
    await send();
    expect(posts).toBe(1);
    await run(answer, 30);
    expect(title()).toBe("Save your first listing");
  });
});
