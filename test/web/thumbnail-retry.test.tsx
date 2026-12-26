/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeskListing } from "../../web/src/api";
import { Compare } from "../../web/src/Compare";
import { t } from "../../web/src/i18n";
import { PinCard } from "../../web/src/PinCard";
import { ShortlistRow } from "../../web/src/ShortlistRow";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PORTAL = "https://pictures.immobilienscout24.de/a.jpg";
const COPY = "/listings/a/images/i1";

const listing = {
  source: "manual", sourceUrl: "", externalId: null, title: "Home", offer: "buy", priceEur: 350000, livingAreaM2: 90,
  city: "Leipzig", state: "SN", propertyType: "apartment", features: [], images: [], details: [],
} as unknown as ListingInput;
const row = {
  id: "a", status: "open", notes: "", coverUrl: PORTAL, coverCopyPath: COPY, listing, offer: null, nextEvent: null,
  analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
  priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
} as unknown as DeskListing;

const fetchMock = vi.fn<typeof fetch>();
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  fetchMock.mockReset().mockImplementation(async () => new Response("", { status: 404 }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
  window.history.replaceState(null, "", "#/");
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const retry = () => host.querySelector<HTMLButtonElement>(`button[aria-label="${t("unreachable.retry")}"]`);

/** The copy answers 404 and the portal address does not load either. */
async function renderFailed(node: React.ReactNode) {
  await act(async () => root.render(node));
  await act(async () => void host.querySelector("img")!.dispatchEvent(new Event("error")));
}

/** The control is outside every link and button, and asks for the copy again. */
async function pressRetry() {
  const control = retry()!;
  expect(control.parentElement!.closest("a, button, label")).toBeNull();
  expect(control.type).toBe("button");
  expect(fetchMock).toHaveBeenCalledOnce();
  await act(async () => control.click());
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[1]![0]).toBe(COPY);
  expect(host.querySelector("img")?.getAttribute("src")).toBe(PORTAL);
  expect(retry()).toBeNull();
}

describe("a thumbnail that did not load", () => {
  it("is asked for again from a shortlist row, without opening or picking the listing", async () => {
    const onChoose = vi.fn();
    const onPick = vi.fn();
    await renderFailed(<ul><ShortlistRow row={row} selected={false} picked={false} onPick={onPick} onChoose={onChoose} /></ul>);
    expect(retry()!.closest(".sl-thumb")).not.toBeNull();
    await pressRetry();
    expect(onChoose).not.toHaveBeenCalled();
    expect(onPick).not.toHaveBeenCalled();
    expect(window.location.hash).toBe("#/");
  });

  it("is asked for again from a column head of the comparison", async () => {
    const onRemove = vi.fn();
    await renderFailed(<Compare rows={[row]} saved={[row]} assumptions={null} onAdd={() => {}} onRemove={onRemove} />);
    expect(retry()!.closest(".cmp-thumb")).not.toBeNull();
    await pressRetry();
    expect(onRemove).not.toHaveBeenCalled();
    expect(window.location.hash).toBe("#/");
  });

  it("is asked for again from the map's card", async () => {
    const onOpen = vi.fn();
    await renderFailed(<PinCard row={row} picked={false} full={false} onPick={() => {}} onOpen={onOpen} onClose={() => {}} />);
    await pressRetry();
    expect(onOpen).not.toHaveBeenCalled();
  });
});
