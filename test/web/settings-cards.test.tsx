/**
 * @vitest-environment jsdom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Settings } from "../../web/src/Settings";

let root: Root;
let host: HTMLDivElement;

const titles = () => [...host.querySelectorAll("h2")].map((title) => title.textContent);
const render = (session: "token" | "proxy", section?: string) =>
  act(async () =>
    root.render(<Settings token="" section={section} session={session} onForgetToken={vi.fn()} model={<h2>Language model</h2>} />),
  );

beforeEach(() => {
  localStorage.clear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "execCommand");
});

describe("the settings cards", () => {
  it("shows four cards, a list that jumps to each, and a way to the assumptions", async () => {
    await render("token");
    expect(titles()).toEqual(["Language model", "Use from other tools", "This desk", "Phone and browser"]);
    expect([...host.querySelectorAll(".settings-nav a")].map((link) => link.getAttribute("href"))).toEqual([
      "#/settings/model",
      "#/settings/tools",
      "#/settings/desk",
      "#/settings/phone-and-browser",
      "#/assumptions",
    ]);
    expect(host.querySelector('.settings-links a[href="#/assumptions"]')).not.toBeNull();
    expect(host.textContent).toContain("Opened with the server token");
  });

  it("scrolls to the card the address names", async () => {
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id);
    };
    await render("token", "desk");
    expect(scrolled).toEqual(["settings-desk"]);
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  });

  it("offers no token button behind a sign-in proxy", async () => {
    await render("proxy");
    expect(host.textContent).toContain("Signed in through your sign-in proxy");
    expect(host.textContent).not.toContain("Forget the token");
  });

  it("offers the export in a browser but not inside the apps", async () => {
    const buttons = () => [...host.querySelectorAll("button")].map((each) => each.textContent).filter((text) => text === "CSV" || text === "JSON");
    await render("token");
    expect(buttons()).toEqual(["CSV", "JSON"]);
    // An older app: it has the bridge, but no export listener.
    vi.stubGlobal("duomoApp", { postMessage: () => {} });
    await act(async () => root.render(<Settings token="" session="token" onForgetToken={vi.fn()} phone={<h2>Phone</h2>} />));
    expect(titles()).toContain("This desk");
    expect(buttons()).toEqual([]);
  });

  it("copies a snippet without a clipboard", async () => {
    vi.stubGlobal("navigator", {});
    Object.defineProperty(document, "execCommand", { value: vi.fn(() => true), configurable: true });
    await render("token");
    await act(async () => host.querySelector<HTMLButtonElement>(".snippet button")?.click());
    expect(host.querySelector(".snippet [role=status]")?.textContent).toBe("Copied.");
  });
});
