/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeskListing, Place } from "../../web/src/api";
import { Compare } from "../../web/src/Compare";
import { PlaceDistances } from "../../web/src/PlaceDistances";
import { DeskPlaces } from "../../web/src/places";
import { PlacesSettings } from "../../web/src/PlacesSettings";

/** jsdom has no WebGL. The stand-in only says where its crosshair is. */
vi.mock("../../web/src/Map", () => ({
  ListingMap: ({ onPlace }: { onPlace: (latitude: number, longitude: number) => Promise<void> }) => (
    <button type="button" className="fake-map" onClick={() => void onPlace(48.1, 11.5)}>
      Set point here
    </button>
  ),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const places: Place[] = [{ id: "a", name: "Anna's work", latitude: 48.3, longitude: 10.9 }];

function row(id: string, meters: number | null, precision: "exact" | "approximate" = "exact") {
  return {
    id,
    listing: { title: id, city: "", offer: "buy", locationPrecision: precision },
    analysis: { flags: [] },
    placeDistances: meters == null ? null : [{ placeId: "a", meters }],
  } as unknown as DeskListing;
}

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
});

const render = (content: React.ReactNode) => act(async () => root.render(<DeskPlaces.Provider value={places}>{content}</DeskPlaces.Provider>));

describe("distances on the desk", () => {
  it("names the place, the distance and the straight line", async () => {
    await render(<PlaceDistances row={row("x", 12_300)} />);
    expect(host.querySelector("li")?.textContent).toBe("Anna's work 12 km (straight line)");
    await render(<PlaceDistances row={row("x", 850, "approximate")} />);
    expect(host.querySelector("li")?.textContent).toBe("Anna's work about 850 m (straight line)");
  });

  it("asks for a point instead of showing 0 km", async () => {
    await render(<PlaceDistances row={row("x", null)} />);
    expect(host.querySelector("p")?.textContent).toBe("Set a point to see distances");
    expect(host.textContent).not.toContain("km");
  });

  it("shows them in Compare as a last group, Location, and marks the nearest", async () => {
    const rows = [row("x", 3400), row("y", null), row("z", 900)];
    await render(<Compare rows={rows} saved={rows} assumptions={null} onAdd={() => {}} onRemove={() => {}} />);
    const groups = host.querySelectorAll(".compare tbody");
    const last = groups[groups.length - 1]!;
    expect(last.querySelector(".cmp-group")?.textContent).toBe("Location");
    expect(last.textContent).toContain("Anna's work");
    const cells = [...last.querySelectorAll("tr:last-child td")].map((cell) => cell.textContent);
    expect(cells).toEqual(["3.4 km (straight line)", "Set a point to see distances", "900 m (straight line) Nearest"]);
  });
});

describe("the places card", () => {
  it("adds a place at the crosshair and removes one", async () => {
    const sent: unknown[] = [];
    vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      sent.push(body.places);
      return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    });
    await render(
      <PlacesSettings token="t" places={places} onChanged={async () => {}} />,
    );
    const button = (label: string) => [...host.querySelectorAll("button")].find((found) => found.textContent === label)!;
    const input = [...host.querySelectorAll("input")].at(-1)!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Gym");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => button("Choose on the map").click());
    await act(async () => {
      button("Set point here").click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(sent[0]).toEqual([...places, { name: "Gym", latitude: 48.1, longitude: 11.5 }]);
    expect(host.querySelector(".fake-map")).toBeNull();

    await act(async () => button("Remove").click());
    expect(sent[1]).toEqual([]);
  });
});
