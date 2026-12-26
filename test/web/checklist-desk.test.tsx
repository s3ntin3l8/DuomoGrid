/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChecklistItem } from "../../web/src/api";
import type { ChecklistApi } from "../../web/src/checklist";
import { Checklist } from "../../web/src/listing/Checklist";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item = (over: Partial<ChecklistItem>): ChecklistItem => ({
  id: null, key: "all.noise", group: "all", text: "Noise with the windows open", state: "open", note: "", updatedAt: null, ...over,
});

let root: Root;
let box: HTMLElement;
let api: ChecklistApi;
let listingId: string;

beforeEach(() => {
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  // The checklists live outside React, so each test has its own listing.
  listingId = crypto.randomUUID();
  api = {
    load: vi.fn(async () => [item({}), item({ key: "all.light", text: "Daylight", state: "ok" })]),
    put: vi.fn(async (key, body) => item({ id: "row", key, ...body })),
    add: vi.fn(async (text) => item({ id: "own", key: null, group: "own", text })),
    patch: vi.fn(),
    remove: vi.fn(),
  };
});

afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
});

const show = () => act(async () => root.render(<Checklist listingId={listingId} api={api} />));
const button = (name: string, within: ParentNode = box) =>
  [...within.querySelectorAll("button")].find((node) => node.textContent === name)!;
const click = (node: Element) => act(async () => (node as HTMLElement).click());
const head = () => box.querySelector(".ui-disclosure-head")!;
const first = () => box.querySelector(".cl-item")!;

async function type(field: HTMLTextAreaElement | HTMLInputElement, value: string) {
  const prototype = Object.getPrototypeOf(field) as object;
  await act(async () => {
    field.focus();
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function writeNote(value: string) {
  await click(button("Add a note", first()));
  await type(first().querySelector("textarea")!, value);
  await act(async () => first().querySelector("textarea")!.blur());
}

describe("viewing checklist", () => {
  it("loads when opened and saves each answer on its own", async () => {
    await show();
    expect(api.load).not.toHaveBeenCalled();
    await click(head());
    expect(box.textContent).toContain("1 of 2 checked");
    await click(button("Problem", first()));
    expect(api.put).toHaveBeenCalledWith("all.noise", { state: "problem", note: "" });
    expect(box.textContent).toContain("2 of 2 checked, 1 problem");
    await writeNote("Tram");
    expect(api.put).toHaveBeenLastCalledWith("all.noise", { state: "problem", note: "Tram" });
    expect(box.textContent).not.toContain("Not saved");
  });

  it("marks a failed save and repeats it without losing the note, also after leaving the screen", async () => {
    await show();
    await click(head());
    vi.mocked(api.put).mockRejectedValue(new Error("offline"));
    await writeNote("Loud at the back");
    expect(first().textContent).toContain("Not saved");

    await act(async () => root.unmount());
    root = createRoot(box);
    await show();
    expect(first().textContent).toContain("Not saved");
    expect(first().querySelector("textarea")!.value).toBe("Loud at the back");

    vi.mocked(api.put).mockImplementation(async (key, body) => item({ id: "row", key, ...body }));
    await click(button("Retry", first()));
    expect(api.put).toHaveBeenLastCalledWith("all.noise", { state: "open", note: "Loud at the back" });
    expect(first().textContent).not.toContain("Not saved");
    expect(first().querySelector("textarea")!.value).toBe("Loud at the back");
  });

  it("sends a newer answer after the one under way", async () => {
    await show();
    await click(head());
    let finish = () => {};
    vi.mocked(api.put).mockImplementationOnce(
      (key, body) => new Promise((resolve) => (finish = () => resolve(item({ id: "row", key, ...body })))),
    );
    await click(button("OK", first()));
    await click(button("Problem", first()));
    expect(api.put).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(api.put).toHaveBeenLastCalledWith("all.noise", { state: "problem", note: "" });
    expect(button("Problem", first()).getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps the typed entry when adding it fails", async () => {
    await show();
    await click(head());
    vi.mocked(api.add).mockRejectedValueOnce(new Error("offline"));
    const field = box.querySelector<HTMLInputElement>(".cl-add input")!;
    await type(field, "Measure the hall");
    await click(button("Add"));
    expect(field.value).toBe("Measure the hall");
    expect(box.textContent).toContain("Not saved");
    await click(button("Add"));
    expect(field.value).toBe("");
    expect(box.textContent).toContain("Our own");
    expect(box.textContent).not.toContain("Not saved");
  });

  it("removes nothing when the confirmation is dismissed", async () => {
    vi.mocked(api.load).mockResolvedValueOnce([item({ id: "own", key: null, group: "own", text: "Measure the hall" })]);
    await show();
    await click(head());
    await click(button("Delete"));
    const dialog = document.querySelector('[role="dialog"]')!;
    await act(async () => {
      dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(api.remove).not.toHaveBeenCalled();
  });

  it("offers a retry when the list cannot be loaded", async () => {
    vi.mocked(api.load).mockRejectedValueOnce(new Error("offline"));
    await show();
    await click(head());
    expect(box.textContent).toContain("Could not load the checklist.");
    await click(button("Try again"));
    expect(box.textContent).toContain("Daylight");
  });
});
