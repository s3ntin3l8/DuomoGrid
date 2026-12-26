/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accessibleName, mountDesk, resetDevice, run, stubServer, unexposed, unmountDesk } from "./desk-mount";

vi.mock("../../web/src/Map", () => ({ ListingMap: () => null }));

/** jsdom does not move the focus on Tab, so this is the order a browser would take. */
function tabOrder(): HTMLElement[] {
  const all = [...document.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, summary, [tabindex]")];
  return all.filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(":disabled, [type=hidden]") &&
      // A browser skips these by itself. What it does not skip, such as aria-hidden, is checked on arrival.
      !element.closest("[inert], [hidden], details:not([open]) > :not(summary)") &&
      !element.hasAttribute("data-radix-focus-guard"),
  );
}

const hiddenFocus = (element: Element | null) =>
  !element || element === document.body || unexposed(element) || element.closest(".ui-hidden, .sr-only") !== null;

async function tabThrough(): Promise<string[]> {
  const bad: string[] = [];
  const order = tabOrder();
  expect(order.length).toBeGreaterThan(0);
  for (const element of [...order, ...[...order].reverse()]) {
    // A control may leave while another has the focus.
    if (!element.isConnected) continue;
    await run(() => element.focus(), 0);
    if (hiddenFocus(document.activeElement)) bad.push(element.outerHTML.slice(0, 120));
  }
  return bad;
}

const escape = () => run(() => document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })), 30);
const overlay = () => document.querySelector('[role="dialog"], .ui-popover');

async function open(selector: string) {
  const opener = document.querySelector<HTMLElement>(selector);
  expect(opener, selector).not.toBeNull();
  await run(() => {
    opener!.focus();
    opener!.click();
  }, 30);
  expect(overlay(), selector).not.toBeNull();
}

/** Opens what `selector` opens, tabs through it, and leaves it with Escape. */
async function visit(selector: string) {
  await open(selector);
  expect(overlay()!.contains(document.activeElement)).toBe(true);
  const order = tabOrder().filter((element) => overlay()!.contains(element));
  for (const element of order) {
    await run(() => element.focus(), 0);
    expect(hiddenFocus(document.activeElement), element.outerHTML.slice(0, 120)).toBe(false);
  }
  await escape();
  expect(overlay(), `${selector} stays open`).toBeNull();
  expect(hiddenFocus(document.activeElement)).toBe(false);
}

beforeEach(() => {
  resetDevice();
  stubServer();
});
afterEach(() => {
  unmountDesk();
  vi.unstubAllGlobals();
});

describe("the desk with the keyboard", () => {
  it("never puts the focus on something hidden on the shortlist, and leaves the filters with Escape", async () => {
    await mountDesk("#/");
    expect(await tabThrough()).toEqual([]);
    expect(tabOrder().map(accessibleName)).toContain("Home a");
    await visit(".sl-filters");
  });

  it("never does so on a listing, and leaves its menu, its photos and the assistant with Escape", async () => {
    await mountDesk("#/listing/a");
    expect(await tabThrough()).toEqual([]);
    await visit(".lp-more");
    await visit(".lp-cover .shot");
    await visit(".lp-ask");
  });

  it("never does so in the settings", async () => {
    await mountDesk("#/settings");
    expect(await tabThrough()).toEqual([]);
  });
});
