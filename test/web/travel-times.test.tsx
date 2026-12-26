/**
 * @vitest-environment jsdom
 */
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeskListing, Place, TravelTimes } from "../../web/src/api";
import { Compare } from "../../web/src/Compare";
import { PlaceDistances } from "../../web/src/PlaceDistances";
import { DeskPlaces } from "../../web/src/places";
import { useTravelTimes } from "../../web/src/useTravelTimes";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const places: Place[] = [{ id: "a", name: "Work", latitude: 48.3, longitude: 10.9 }];

function row(travelTimes: TravelTimes | null, precision: "exact" | "approximate" = "exact") {
  return {
    id: "x",
    listing: { title: "x", city: "", offer: "buy", latitude: 48, longitude: 11, locationPrecision: precision },
    analysis: { flags: [] },
    descriptionFindings: {},
    placeDistances: [{ placeId: "a", meters: 3400 }],
    travelTimes,
  } as unknown as DeskListing;
}

const ready: TravelTimes = {
  status: "ready",
  items: [
    { placeId: "a", mode: "car", seconds: 840 },
    { placeId: "a", mode: "foot", seconds: null },
  ],
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const compare = (rows: DeskListing[]) => <Compare rows={rows} saved={rows} assumptions={null} onAdd={() => {}} onRemove={() => {}} />;

const render = (content: React.ReactNode) => act(async () => root.render(<DeskPlaces.Provider value={places}>{content}</DeskPlaces.Provider>));

describe("travel times on the desk", () => {
  it("shows minutes per mode, and says what the service does not know", async () => {
    await render(<PlaceDistances row={row(ready)} />);
    expect(host.querySelector("li .meta")?.textContent).toBe("by car 14 min · on foot: no route");
    expect(host.textContent).toContain("no public transport and no live traffic");
    expect(host.querySelector("a")).toBeNull();
    await render(<PlaceDistances row={row(ready, "approximate")} />);
    expect(host.querySelector("li .meta")?.textContent).toContain("by car about 14 min");
  });

  it("says nothing while travel times are off", async () => {
    await render(<PlaceDistances row={row({ status: "off", items: [] })} />);
    expect(host.textContent).not.toContain("openrouteservice");
    expect(host.querySelector("li .meta")).toBeNull();
  });

  it("says that they are being read, or could not be", async () => {
    await render(<PlaceDistances row={row({ status: "pending", items: [] })} />);
    expect(host.textContent).toContain("Reading the travel times");
    await render(<PlaceDistances row={row({ status: "failed", items: [] })} />);
    expect(host.textContent).toContain("could not be read");
  });

  it("shows them in Compare", async () => {
    await render(compare([row(ready), { ...row({ status: "pending", items: [] }), id: "y" }]));
    const cells = [...host.querySelectorAll("tbody:last-of-type tr:last-child td")].map((cell) => cell.textContent);
    expect(cells).toEqual(["3.4 km (straight line)by car 14 minon foot: no route", "3.4 km (straight line)Open the listing to read travel times"]);
    expect(host.textContent).toContain("openrouteservice");
    // After a moved pin the row has none at all.
    await render(compare([row(null)]));
    expect(host.textContent).toContain("Open the listing to read travel times");
  });
});

describe("reading the travel times", () => {
  function Shown({ first }: { first: DeskListing }) {
    const [rows, setRows] = useState([first]);
    useTravelTimes(rows[0], "t", setRows);
    return <p>{rows[0].travelTimes?.status ?? "none"}</p>;
  }

  const answers = (...list: TravelTimes[]) => {
    const request = vi.fn(async () => {
      const next = list.length > 1 ? list.shift()! : list[0];
      return new Response(JSON.stringify(row(next)), { headers: { "content-type": "application/json" } });
    });
    vi.stubGlobal("fetch", request);
    return request;
  };
  const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  const pending = (): TravelTimes => ({ status: "pending", items: [] });

  it("asks again for as long as the answer is pending, and no longer", async () => {
    vi.useFakeTimers();
    const request = answers(pending(), ready);
    await render(<Shown first={row(pending())} />);
    await wait(10_000);
    expect(request).not.toHaveBeenCalled();
    await wait(1_000);
    expect(request).toHaveBeenCalledTimes(1);
    expect(host.textContent).toBe("pending");
    await wait(11_000);
    expect(host.textContent).toBe("ready");
    await wait(60_000);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("reads at once after a write that answered without them", async () => {
    vi.useFakeTimers();
    const request = answers(pending(), ready);
    await render(<Shown first={row(null)} />);
    await wait(0);
    expect(host.textContent).toBe("pending");
    await wait(11_000);
    expect(host.textContent).toBe("ready");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("says failed when the read fails", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 500 }));
    await render(<Shown first={row(null)} />);
    await wait(0);
    expect(host.textContent).toBe("failed");
  });
});
