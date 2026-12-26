/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Place } from "../../web/src/api";
import { PlacesSettings } from "../../web/src/PlacesSettings";

const toast = vi.hoisted(() => ({
  saved: vi.fn<(options: { undo: () => void }) => void>(),
  failed: vi.fn<(options?: { retry: () => void }) => void>(),
}));
vi.mock("../../web/src/ui/Toast", () => ({ useSaveToast: () => toast }));

/** jsdom has no WebGL. The stand-in offers the two ways out of placing. */
vi.mock("../../web/src/Map", () => ({
  ListingMap: (props: { onPlace: (latitude: number, longitude: number) => Promise<void>; onCancelPlacing: () => void }) => (
    <div className="fake-map">
      <button type="button" onClick={() => void props.onPlace(48.1, 11.5)}>
        Set point here
      </button>
      <button type="button" onClick={props.onCancelPlacing}>
        Cancel
      </button>
    </div>
  ),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const work: Place = { id: "a", name: "Work", latitude: 48.3, longitude: 10.9 };
const school: Place = { id: "b", name: "School", latitude: 48.2, longitude: 11.0 };

let host: HTMLDivElement;
let root: Root;
let sent: Place[][];
/** The status of the next answers. */
let status: number;

beforeEach(() => {
  sent = [];
  status = 200;
  toast.saved.mockClear();
  toast.failed.mockClear();
  vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
    sent.push((JSON.parse(String(init.body)) as { places: Place[] }).places);
    return new Response(status === 200 ? String(init.body) : JSON.stringify({ error: "Name is too long" }), { status });
  });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const render = (places: Place[]) =>
  act(async () => {
    root.render(<PlacesSettings token="t" places={places} onChanged={async () => {}} />);
    await settle();
  });
const run = (action: () => void) =>
  act(async () => {
    action();
    await settle();
  });
const button = (label: string) =>
  [...host.querySelectorAll("button")].find((found) => (found.getAttribute("aria-label") ?? found.textContent) === label)!;
const type = (input: HTMLInputElement, value: string) =>
  run(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const submit = (input: HTMLInputElement) =>
  run(() => input.form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

describe("the places card", () => {
  it("renames a place and undoes it", async () => {
    await render([work, school]);
    const field = host.querySelector("input")!;
    await submit(field);
    await type(field, "  ");
    await submit(field);
    expect(sent).toEqual([]);

    await type(field, " Office ");
    await submit(field);
    expect(sent[0]).toEqual([{ ...work, name: "Office" }, school]);

    await run(() => toast.saved.mock.calls[0]![0].undo());
    expect(sent[1]).toEqual([work, school]);

    status = 500;
    await run(() => toast.saved.mock.calls[0]![0].undo());
    expect(toast.failed).toHaveBeenCalled();
  });

  it("moves a point, or leaves it on cancel", async () => {
    await render([work, school]);
    await run(() => button("Move point of Work").click());
    await run(() => button("Cancel").click());
    expect(host.querySelector(".fake-map")).toBeNull();

    await run(() => button("Move point of School").click());
    await run(() => button("Set point here").click());
    expect(sent).toEqual([[work, { ...school, latitude: 48.1, longitude: 11.5 }]]);

    await run(() => button("Move point of Work").click());
    await run(() => button("Remove Work").click());
    expect(host.querySelector(".fake-map")).toBeNull();
  });

  it("shows a refusal at the field and offers to retry anything else", async () => {
    await render([work]);
    status = 400;
    await run(() => button("Remove Work").click());
    expect(host.querySelector("[role=alert]")?.textContent).toBeTruthy();
    expect(toast.failed).not.toHaveBeenCalled();

    status = 500;
    await run(() => button("Remove Work").click());
    status = 200;
    await run(() => toast.failed.mock.calls[0]![0]!.retry());
    expect(sent).toHaveLength(3);
    expect(toast.saved).toHaveBeenCalled();
  });

  it("says when there is none yet and when the list is full", async () => {
    await render([]);
    expect(host.textContent).toContain("No places yet.");
    const field = host.querySelector("input")!;
    await submit(field);
    expect(host.querySelector(".fake-map")).toBeNull();
    await type(field, "Gym");
    await submit(field);
    expect(host.querySelector(".fake-map")).not.toBeNull();

    await render(Array.from({ length: 8 }, (_, index) => ({ ...work, id: String(index) })));
    expect(host.textContent).toContain("You can keep up to 8 places.");
  });
});
