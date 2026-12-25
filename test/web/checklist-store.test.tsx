/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChecklistItem } from "../../web/src/api";
import * as store from "../../web/src/checklist";
import type { ChecklistApi } from "../../web/src/checklist";
import { Checklist } from "../../web/src/listing/Checklist";
import { Toaster } from "../../web/src/ui/Toast";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item = (over: Partial<ChecklistItem>): ChecklistItem => ({
  id: null, key: "all.noise", group: "all", text: "Noise with the windows open", state: "open", note: "", updatedAt: null, ...over,
});
const own = item({ id: "own", key: null, group: "own", text: "Measure the hall" });
const stored = (body: object) => item({ id: "row", ...body });

let root: Root;
let box: HTMLElement;
let api: ChecklistApi;
let listingId: string;
const toast = { saved: vi.fn(), failed: vi.fn(), done: vi.fn() };

beforeEach(() => {
  vi.clearAllMocks();
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  listingId = crypto.randomUUID();
  api = {
    load: vi.fn(async () => [item({}), own]),
    put: vi.fn(async (_key, body) => stored(body)),
    add: vi.fn(async (text) => ({ ...own, id: "new", text })),
    patch: vi.fn(async (_id, body) => ({ ...own, ...body })),
    remove: vi.fn(async () => ({ deleted: true })),
  };
});

afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  document.body.innerHTML = "";
});

const show = () =>
  act(async () =>
    root.render(
      <>
        <Checklist listingId={listingId} api={api} />
        <Toaster />
      </>,
    ),
  );
const button = (name: string, within: ParentNode = document.body) =>
  [...within.querySelectorAll("button")].find((node) => node.textContent === name)!;
const click = (node: Element) => act(async () => (node as HTMLElement).click());
const current = () => {
  let value!: store.Checklist;
  const Probe = () => {
    value = store.useChecklist(listingId);
    return null;
  };
  const probe = createRoot(document.createElement("div"));
  act(() => probe.render(<Probe />));
  act(() => probe.unmount());
  return value;
};

/** A request that waits until the test lets it through or fails it. */
function held<T>(value: () => T) {
  let release!: () => void;
  let fail!: () => void;
  const promise = new Promise<T>((resolve, reject) => {
    release = () => resolve(value());
    fail = () => reject(new Error("offline"));
  });
  return { promise, release, fail };
}

describe("checklist store", () => {
  it("ignores an item it does not have and saves nothing that did not change", async () => {
    await store.load(api, listingId);
    store.draft(listingId, "all.light", { state: "ok" });
    await store.commit(api, toast, listingId, "all.noise");
    store.draft(listingId, "all.noise", { state: "open" });
    await store.commit(api, toast, listingId, "all.noise");
    expect(api.put).not.toHaveBeenCalled();
    expect(current().drafts).toEqual({});
  });

  it("undoes a saved answer and retries from the toast", async () => {
    await store.load(api, listingId);
    vi.mocked(api.put).mockRejectedValueOnce(new Error("offline"));
    store.draft(listingId, "all.noise", { state: "ok" });
    await store.commit(api, toast, listingId, "all.noise");
    await act(async () => toast.failed.mock.calls[0]![0].retry());
    expect(current().drafts).toEqual({});
    await act(async () => toast.saved.mock.calls[0]![0].undo());
    expect(api.put).toHaveBeenLastCalledWith("all.noise", { state: "open", note: "" });
  });

  it("keeps a note typed while the answer is on its way", async () => {
    await store.load(api, listingId);
    const request = held(() => stored({ state: "ok" }));
    vi.mocked(api.put).mockReturnValueOnce(request.promise);
    store.draft(listingId, "all.noise", { state: "ok" });
    const saving = store.commit(api, toast, listingId, "all.noise");
    store.draft(listingId, "all.noise", { note: "Tr" });
    request.release();
    await saving;
    expect(current().drafts["all.noise"]).toMatchObject({ note: "Tr", sending: false, failed: false, want: null });
  });

  it.each(["release", "fail"] as const)("forgets an entry deleted while it was being saved (%s)", async (end) => {
    await store.load(api, listingId);
    const request = held(() => ({ ...own, state: "ok" as const }));
    vi.mocked(api.patch).mockReturnValueOnce(request.promise);
    store.draft(listingId, "own", { state: "ok" });
    const saving = store.commit(api, toast, listingId, "own");
    await store.remove(api, listingId, "own");
    request[end]();
    await saving;
    expect(current().items!.map(store.refOf)).toEqual(["all.noise"]);
    expect(current().drafts).toEqual({});
    expect(toast.failed).not.toHaveBeenCalled();
  });

  it("reads again after a write and keeps an unsaved question the listing lost", async () => {
    const early = held(() => [item({})]);
    vi.mocked(api.load).mockReturnValueOnce(early.promise);
    const loading = store.load(api, listingId);
    store.setText(listingId, "Attic");
    await store.add(api, toast, listingId);
    early.release();
    await loading;
    expect(api.load).toHaveBeenCalledTimes(2);

    vi.mocked(api.put).mockRejectedValue(new Error("offline"));
    store.draft(listingId, "all.noise", { state: "ok" });
    await store.commit(api, toast, listingId, "all.noise");
    vi.mocked(api.load).mockResolvedValueOnce([own]);
    await store.load(api, listingId);
    expect(current().items!.map(store.refOf)).toEqual(["own", "all.noise"]);
  });

  it("adds one entry at a time, keeps a newer text and retries from the toast", async () => {
    store.setText(listingId, "  ");
    await store.add(api, toast, listingId);
    expect(api.add).not.toHaveBeenCalled();

    const request = held(() => own);
    vi.mocked(api.add).mockReturnValueOnce(request.promise);
    store.setText(listingId, "Attic");
    const adding = store.add(api, toast, listingId);
    await store.add(api, toast, listingId);
    store.setText(listingId, "Shed");
    request.release();
    await adding;
    expect(api.add).toHaveBeenCalledTimes(1);
    expect(current().text).toBe("Shed");

    vi.mocked(api.add).mockRejectedValueOnce(new Error("offline"));
    await store.add(api, toast, listingId);
    await act(async () => toast.failed.mock.calls[0]![0].retry());
    expect(current()).toMatchObject({ text: "", addFailed: false });
  });
});

describe("checklist screen", () => {
  const open = async () => {
    await show();
    await click(box.querySelector(".ui-disclosure-head")!);
  };

  it("saves a half-typed note when the screen is left", async () => {
    await open();
    await act(async () => store.draft(listingId, "all.noise", { note: "Tram" }));
    await act(async () => root.unmount());
    root = createRoot(box);
    expect(api.put).toHaveBeenCalledWith("all.noise", { state: "open", note: "Tram" });
  });

  it("deletes an entry of one's own after a confirmation, also on a second try", async () => {
    await open();
    await click(button("Delete"));
    const dialog = () => document.querySelector('[role="dialog"]')!;
    await click(button("Keep", dialog()));
    expect(api.remove).not.toHaveBeenCalled();

    vi.mocked(api.remove).mockRejectedValueOnce(new Error("offline"));
    await click(button("Delete"));
    await click(button("Delete", dialog()));
    expect(box.textContent).toContain("Measure the hall");
    await click(button("Retry"));
    expect(api.remove).toHaveBeenCalledTimes(2);
    expect(box.textContent).not.toContain("Measure the hall");
  });
});
