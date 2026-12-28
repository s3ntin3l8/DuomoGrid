/**
 * @vitest-environment jsdom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExportRow } from "../../web/src/ExportRow";
import { canExport } from "../../web/src/nativeFiles";
import { Toaster } from "../../web/src/ui/Toast";

let root: Root;
let host: HTMLDivElement;
let saved: { name: string; href: string }[];
const revoke = vi.fn();

const button = (label: string) => [...host.querySelectorAll("button")].find((each) => each.textContent === label)!;
const press = (label: string) => act(async () => button(label).click());
const file = (disposition?: string) =>
  new Response("title\n", { headers: disposition ? { "content-disposition": disposition } : {} });

beforeEach(async () => {
  vi.useFakeTimers();
  saved = [];
  revoke.mockClear();
  URL.createObjectURL = vi.fn(() => "blob:export");
  URL.revokeObjectURL = revoke;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, href: this.href });
  });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <>
        <ExportRow token="secret" />
        <Toaster />
      </>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("where the export row is shown", () => {
  const listener = { postMessage: () => {} };

  it("shows it in a browser", () => {
    expect(canExport()).toBe(true);
  });

  it.each([
    ["an Android app", { duomoApp: listener, duomoPdf: listener }],
    ["an iOS app", { webkit: { messageHandlers: { duomoPdf: listener } } }],
  ])("hides it in %s that cannot save the file", (_, globals) => {
    for (const [name, value] of Object.entries(globals)) vi.stubGlobal(name, value);
    expect(canExport()).toBe(false);
  });

  it.each([
    ["an Android app", { duomoApp: listener, duomoPdf: listener, duomoExport: listener }],
    ["an iOS app", { webkit: { messageHandlers: { duomoPdf: listener, duomoExport: listener } } }],
  ])("shows it in %s that can", (_, globals) => {
    for (const [name, value] of Object.entries(globals)) vi.stubGlobal(name, value);
    expect(canExport()).toBe(true);
  });
});

describe("the export row", () => {
  it("fetches with the token and saves under the server's file name", async () => {
    const fetched = vi.fn(async () => file('attachment; filename="duomogrid-2026-12-28.csv"'));
    vi.stubGlobal("fetch", fetched);
    await press("CSV");
    expect(fetched).toHaveBeenCalledWith("/listings/export?format=csv", { headers: { authorization: "Bearer secret" } });
    expect(saved).toEqual([{ name: "duomogrid-2026-12-28.csv", href: "blob:export" }]);
    expect(revoke).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(60_000));
    expect(revoke).toHaveBeenCalledWith("blob:export");
  });

  it("names the file itself when the answer names none", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => file()));
    await press("JSON");
    expect(saved.map((each) => each.name)).toEqual(["duomogrid.json"]);
  });

  it("says so when the server refuses, and tries again", async () => {
    const fetched = vi.fn(async () => file());
    fetched.mockResolvedValueOnce(new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetched);
    await press("CSV");
    expect(saved).toEqual([]);
    expect(document.body.textContent).toContain("Could not export the listings.");
    const retry = [...document.body.querySelectorAll("button")].find((each) => each.textContent === "Retry")!;
    await act(async () => retry.click());
    expect(saved).toHaveLength(1);
  });

  it.each([
    ["Android", (post: unknown) => vi.stubGlobal("duomoExport", { postMessage: post })],
    ["iOS", (post: unknown) => vi.stubGlobal("webkit", { messageHandlers: { duomoExport: { postMessage: post } } })],
  ])("hands the address to the %s app and fetches nothing itself", async (_, stub) => {
    const post = vi.fn();
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    stub(post);
    await press("CSV");
    await press("JSON");
    expect(post.mock.calls).toEqual([["/listings/export?format=csv"], ["/listings/export?format=json"]]);
    expect(fetched).not.toHaveBeenCalled();
    expect(saved).toEqual([]);
    expect(button("CSV").disabled).toBe(false);
  });

  it("frees the buttons when the server cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    await press("CSV");
    expect(saved).toEqual([]);
    expect(button("CSV").disabled).toBe(false);
  });
});
