/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { t } from "../../web/src/i18n";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Person = { id: string; name: string; login: string | null };
type Sent = { call: string; headers: Record<string, string>; body: unknown };

let host: HTMLDivElement;
let root: Root;
let people: Person[];
let proxyLogin: string | null;
let mode: "token" | "proxy";
let sent: Sent[];

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

/** The server as far as the desk asks it about people. */
function answer(path: string, method: string, headers: Record<string, string>, body: { name?: string; login?: string | null }) {
  if (path === "/people" && method === "GET") {
    const linked = people.find((person) => proxyLogin && person.login === proxyLogin);
    const chosen = people.find((person) => person.id === headers["x-duomo-person"]);
    const me = linked ? { id: linked.id, basis: "login" } : chosen ? { id: chosen.id, basis: "device" } : null;
    return { people, me, proxyLogin };
  }
  if (path === "/people") {
    const person = { id: `p${people.length + 1}`, name: body.name ?? "", login: null };
    people = [...people, person];
    return person;
  }
  const id = path.split("/")[2];
  if (method === "DELETE") {
    people = people.filter((person) => person.id !== id);
    return { deleted: true };
  }
  people = people.map((person) => (person.id === id ? { ...person, ...body } : person));
  return people.find((person) => person.id === id);
}

async function mount(hash = "#/") {
  window.history.replaceState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root.render(<App />);
    await settle();
  });
}

const click = (element: Element | null | undefined) =>
  act(async () => {
    if (!element) throw new Error("Nothing to click");
    (element as HTMLElement).click();
    await settle();
  });

const button = (label: string, within: ParentNode = document.body) =>
  [...within.querySelectorAll("button")].find((found) => found.textContent === label);
const bar = () => host.querySelector(".person-bar");

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  people = [{ id: "p1", name: "Ada", login: null }];
  proxyLogin = null;
  mode = "token";
  sent = [];
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    sent.push({ call: `${method} ${path}`, headers, body });
    const reply = path.startsWith("/people") ? answer(path, method, headers, body)
      : path === "/listings" ? []
      : path.startsWith("/assumptions")
        ? { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: { rates: null, energy: null, oil: null, note: null }, suggestions: { interest: null, notary: null, register: null, commission: null, energy: {} } }
      : path === "/ai/settings" ? { configured: false }
      : path === "/ai/models" ? { models: [] }
      : { mode };
    return new Response(JSON.stringify(reply), { status: 200 });
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("the desk asks who uses this device", () => {
  it("shows the question until a person is chosen, then sends the id", async () => {
    await mount();
    expect(bar()?.textContent).toContain(t("people.who"));
    await click(button("Ada", bar()!));
    expect(localStorage.getItem("duomo.person")).toBe("p1");
    expect(sent.at(-1)).toMatchObject({ call: "GET /people", headers: { "x-duomo-person": "p1" } });
    expect(bar()).toBeNull();
  });

  it("adds a name and takes it for this device", async () => {
    people = [];
    await mount();
    await type(bar()!.querySelector("input")!, "Bo");
    await click(button(t("people.add"), bar()!));
    expect(localStorage.getItem("duomo.person")).toBe("p1");
    expect(bar()).toBeNull();
  });

  it("can be closed", async () => {
    await mount();
    await click(bar()!.querySelector(`[aria-label="${t("people.dismiss")}"]`));
    expect(bar()).toBeNull();
    expect(localStorage.getItem("duomo.person")).toBeNull();
  });

  it("keeps the person when the desk is locked", async () => {
    localStorage.setItem("duomo.person", "p1");
    await mount("#/settings/desk");
    await click(button(t("desk.forget")));
    expect(localStorage.getItem("duomo.token")).toBeNull();
    expect(localStorage.getItem("duomo.person")).toBe("p1");
  });

  it("sends no Authorization header behind the proxy", async () => {
    mode = "proxy";
    await mount();
    await click(button("Ada", bar()!));
    for (const request of sent) expect(request.headers).not.toHaveProperty("authorization");
  });
});

describe("Settings → People", () => {
  it("links the proxy's login and unlinks it again", async () => {
    mode = "proxy";
    proxyLogin = "ada";
    await mount("#/settings/people");
    await click(button(t("people.link", { login: "ada" })));
    expect(people[0].login).toBe("ada");
    expect(host.textContent).toContain(t("people.byLogin", { name: "Ada" }));
    await click(button(t("people.unlink")));
    expect(people[0].login).toBeNull();
  });

  it("renames, and removes only after a confirmation, forgetting this device's person", async () => {
    localStorage.setItem("duomo.person", "p1");
    await mount("#/settings/people");
    await type(host.querySelector<HTMLInputElement>(".person-row input")!, "Ada L.");
    await click(button(t("people.rename")));
    expect(people[0].name).toBe("Ada L.");

    await click(button(t("people.remove"), host.querySelector(".person-row")!));
    expect(people).toHaveLength(1);
    await click(button(t("people.remove"), document.querySelector(".ui-dialog")!));
    expect(people).toHaveLength(0);
    expect(localStorage.getItem("duomo.person")).toBeNull();
  });
});
