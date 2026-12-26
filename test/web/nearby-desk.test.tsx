/**
 * @vitest-environment jsdom
 */
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AMENITY_CATEGORIES } from "../../src/domain/amenities";
import { NEARBY_KEYS, type DeskListing, type Nearby as Places } from "../../web/src/api";
import { when } from "../../web/src/format";
import { t } from "../../web/src/i18n";
import { de } from "../../web/src/i18n/de";
import { en } from "../../web/src/i18n/en";
import { Nearby } from "../../web/src/listing/Nearby";
import { useNearby } from "../../web/src/useNearby";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const place = (name: string | null, metres: number) => ({ name, latitude: 48, longitude: 11 + metres / 1e6, metres });

const ready: Places = {
  status: "ready",
  fetchedAt: "2026-05-02T10:00:00.000Z",
  categories: [
    { key: "supermarket", label: "Supermarket", radiusM: 2000, places: [place("First", 111), place("Second", 222), place(null, 1500)] },
    { key: "bakery", label: "Bakery", radiusM: 2000, places: [] },
    { key: "station", label: "Railway station", radiusM: 10_000, places: [] },
  ],
};
const none = (status: Places["status"]): Places => ({ status, fetchedAt: null, categories: null });

function row(nearby: Places | null, over: Partial<DeskListing["listing"]> = {}): DeskListing {
  return { id: "a", nearby, listing: { latitude: 48, longitude: 11, locationPrecision: "exact", ...over } } as DeskListing;
}

function render(node: React.ReactNode) {
  const host = document.createElement("div");
  root = createRoot(host);
  act(() => root!.render(node));
  return host;
}

describe("the Nearby section", () => {
  it.each([
    ["when off", row(none("off"))],
    ["without a point", row(ready, { latitude: null, longitude: null })],
    ["before an answer", row(null)],
  ])("shows nothing %s", (_name, shown) => {
    expect(render(<Nearby row={shown} />).textContent).toBe("");
  });

  it.each([
    ["pending", "nearby.pending"],
    ["failed", "nearby.failed"],
  ] as const)("says so while %s without places", (status, key) => {
    const text = render(<Nearby row={row(none(status))} />).textContent!;
    expect(text.startsWith(t("nearby.title") + t(key))).toBe(true);
    expect(text.includes(t("unreachable.retry"))).toBe(status === "failed");
  });

  it("keeps older places after a failure and dates them", () => {
    const text = render(<Nearby row={row({ ...ready, status: "failed" })} />).textContent;
    expect(text).toContain(t("nearby.stale", { date: when(ready.fetchedAt!) }));
    expect(text).toContain("First");
  });

  it("shows the nearest, the others on demand, and the radius of an empty category", () => {
    const host = render(<Nearby row={row(ready)} />);
    expect(host.textContent).toContain("First");
    expect(host.textContent).not.toContain("Second");
    expect(host.textContent).toContain(t("nearby.none", { distance: "2 km" }));
    expect(host.textContent).toContain(t("nearby.none", { distance: "10 km" }));
    expect(host.textContent).not.toContain(t("nearby.approximate"));

    const toggle = host.querySelector("button")!;
    act(() => toggle.click());
    expect(host.textContent).toContain("Second");
    expect(host.textContent).toContain(t("nearby.unnamed"));
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    act(() => toggle.click());
    expect(host.textContent).not.toContain("Second");
  });

  it("says that an approximate point is the middle of an area", () => {
    const text = render(<Nearby row={row(ready, { locationPrecision: "approximate" })} />).textContent;
    expect(text).toContain(t("nearby.approximate"));
  });

  it("has a text in both languages for every category of the server", () => {
    const keys = AMENITY_CATEGORIES.map((category) => category.key);
    expect([...NEARBY_KEYS]).toEqual(keys);
    for (const key of keys) {
      expect(en).toHaveProperty([`nearby.${key}`]);
      expect(de).toHaveProperty([`nearby.${key}`]);
    }
  });
});

function Desk({ start = none("pending") }: { start?: Places }) {
  const [rows, setRows] = useState([row(start)]);
  useNearby(rows[0], "token", setRows);
  return <Nearby row={rows[0]} />;
}

describe("asking again after a pending answer", () => {
  it.each([
    ["ready", ready, "First"],
    ["failed", none("failed"), t("nearby.failed")],
  ])("goes on until the answer is %s", async (_status, last, shown) => {
    vi.useFakeTimers();
    const answers = [none("pending"), none("pending"), last];
    const request = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(row(answers.shift()!))));
    vi.stubGlobal("fetch", request);
    const host = render(<Desk />);
    for (let i = 0; i < 3; i++) await act(() => vi.advanceTimersByTimeAsync(8000));
    expect(request).toHaveBeenCalledTimes(3);
    expect(host.textContent).toContain(shown);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(request).toHaveBeenCalledTimes(3);
  });
});

describe("a read that fails", () => {
  it.each([
    ["keeps the places on show", { ...ready, status: "pending" as const }, "First"],
    ["says so without places", none("pending"), t("nearby.failed")],
  ])("%s", async (_name, start, shown) => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => new Response("{}", { status: 500 })));
    const host = render(<Desk start={start} />);
    await act(() => vi.advanceTimersByTimeAsync(8000));
    expect(host.textContent).toContain(shown);
  });
});
