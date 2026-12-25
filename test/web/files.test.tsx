/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import type { Attachment } from "../../web/src/api";
import { t } from "../../web/src/i18n";
import { PHOTO_MAX_SIDE, preparePhoto } from "../../web/src/photos";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const file = (id: string, name: string, mime: string): Attachment => ({ id, name, mime, bytes: 1_500_000, createdAt: "2026-01-02T00:00:00.000Z" });

function row(id: string, attachments: Attachment[]) {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: `Home ${id}`, offer: "buy", priceEur: 350000, livingAreaM2: 100,
    city: "Darmstadt", state: "HE", propertyType: "apartment", features: [], images: [], details: [], description: null,
  } as unknown as ListingInput;
  return {
    id, status: "open", notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2026-01-01", listing,
    analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
    rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, nextEvent: null,
    events: [], attachments, attachmentCount: attachments.length,
    observations: [], descriptionFindings: { items: [], renovatedYear: null, heatingReplacedYear: null },
    priceHistory: { points: [], reductions: 0, increases: 0, totalChangeEur: null, totalChangePct: null, lastChangeAt: null, startedAt: "2026-01-01", startedBasis: "saved", daysOnMarket: 0 },
  };
}

/** Uploads that answer only when the test says so. */
class FakeXhr {
  static sent: FakeXhr[] = [];
  url = "";
  headers: Record<string, string> = {};
  status = 0;
  responseText = "";
  upload: { onprogress?: (event: unknown) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  open(_method: string, url: string) {
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send() {
    FakeXhr.sent.push(this);
  }
  async answer(status: number, body: unknown) {
    this.status = status;
    this.responseText = JSON.stringify(body);
    await act(async () => this.onload?.());
  }
}

const calls: { url: string; method: string; headers: Record<string, string> }[] = [];
let rows: ReturnType<typeof row>[] = [];
let host: HTMLDivElement;
let root: Root;
let made = 0;
let run = 0;
// Set by a test to keep a detail read waiting, or to make it fail.
let detail: ((found: unknown) => Promise<Response>) | null = null;
const revoke = vi.fn();
// The upload queue lives outside React, so each test needs listing ids of its own.
let ids: [string, string];

beforeEach(() => {
  run += 1;
  ids = [`a${run}`, `b${run}`];
  FakeXhr.sent = [];
  calls.length = 0;
  made = 0;
  detail = null;
  revoke.mockReset();
  localStorage.setItem("duomo.token", "secret");
  sessionStorage.clear();
  rows = [row(ids[0], [file("p1", "kitchen.jpg", "image/jpeg"), file("d1", "minutes.pdf", "application/pdf")]), row(ids[1], [])];
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  URL.createObjectURL = vi.fn(() => `blob:${++made}`);
  URL.revokeObjectURL = revoke;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ url: path, method, headers: { ...(init?.headers as Record<string, string>) } });
    if (path.includes("/attachments/")) {
      if (method === "PATCH") return Response.json(file("d1", (JSON.parse(String(init?.body)) as { name: string }).name, "application/pdf"));
      if (method === "DELETE") return Response.json({ deleted: true });
      return new Response("bytes");
    }
    const found = rows.find((item) => path === `/listings/${item.id}`);
    if (found && detail) return detail(found);
    // Like the server, the list carries no file lists and no description findings.
    const light = rows.map((item) => ({ ...item, attachments: null, descriptionFindings: null }));
    return Response.json(
      found ?? (path === "/listings" ? light
        : path === "/assumptions" ? { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null }
        : path === "/ai/settings" ? null
        : { mode: "token" }),
    );
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

async function mount(id: string) {
  window.location.hash = `#/listing/${id}/visit`;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<App />));
  await settle();
}

async function go(id: string) {
  await act(async () => {
    window.location.hash = `#/listing/${id}/visit`;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  await settle();
}

async function pick(...names: string[]) {
  const input = host.querySelector<HTMLInputElement>("input[type=file]")!;
  const files = names.map((name) => new File(["%PDF-"], name, { type: "application/pdf" }));
  Object.defineProperty(input, "files", { configurable: true, value: files });
  await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
  await settle();
}

const button = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
const named = (action: "files.retry" | "files.rename" | "files.delete" | "files.open", name: string) => button(t("files.named", { action: t(action), name }));
const press = async (element: HTMLElement | null) => {
  await act(async () => element!.click());
  await settle();
};
const documents = () => host.querySelector(`ul[aria-label="${t("files.documents")}"]`)?.textContent ?? "";

describe("our photos and documents", () => {
  it("shows photos and documents, with a file input that offers camera and library", async () => {
    await mount(ids[0]);
    const input = host.querySelector("input[type=file]")!;
    expect(input.getAttribute("accept")).toBe("image/jpeg,image/png,image/webp,application/pdf");
    expect(input.hasAttribute("multiple")).toBe(true);
    expect(input.hasAttribute("capture")).toBe(false);
    expect(documents()).toContain("minutes.pdf");
    expect(documents()).toContain("1.5 MB");
    expect(host.textContent).toContain("kitchen.jpg");
  });

  it("uploads one after another, keeps a refused file with the server's message and retries it", async () => {
    await mount(ids[0]);
    await pick("big.pdf", "plan.pdf");
    expect(FakeXhr.sent).toHaveLength(1);
    expect(FakeXhr.sent[0].url).toBe(`/listings/${ids[0]}/attachments?name=big.pdf`);
    await FakeXhr.sent[0].answer(413, { error: "A file can be at most 25 MB." });
    await settle();
    expect(FakeXhr.sent).toHaveLength(2);
    await FakeXhr.sent[1].answer(201, file("n2", "plan.pdf", "application/pdf"));
    expect(documents()).toContain("plan.pdf");
    expect(host.textContent).toContain("A file can be at most 25 MB.");

    await press(named("files.retry", "big.pdf"));
    expect(FakeXhr.sent).toHaveLength(3);
    await FakeXhr.sent[2].answer(201, file("n3", "big.pdf", "application/pdf"));
    expect(documents()).toContain("big.pdf");
    expect(host.textContent).not.toContain("A file can be at most 25 MB.");
  });

  it("sends the token only to the desk's own origin", async () => {
    await mount(ids[0]);
    await pick("plan.pdf");
    const sent = [...calls.filter((call) => call.headers.authorization).map((call) => call.url), ...FakeXhr.sent.map((xhr) => xhr.url)];
    expect(sent.length).toBeGreaterThan(1);
    expect(sent.every((url) => new URL(url, window.location.origin).origin === window.location.origin)).toBe(true);
    expect(FakeXhr.sent[0].headers).toEqual({ authorization: "Bearer secret", "content-type": "application/pdf" });
  });

  it("keeps an upload with its listing when the detail is left", async () => {
    await mount(ids[0]);
    await pick("plan.pdf", "second.pdf");
    await go(ids[1]);
    expect(host.textContent).not.toContain("plan.pdf");
    await FakeXhr.sent[0].answer(201, file("n1", "plan.pdf", "application/pdf"));
    await settle();
    expect(FakeXhr.sent[1].url).toContain(`/listings/${ids[0]}/`);
    expect(documents()).toBe("");
    await go(ids[0]);
    expect(documents()).toContain("plan.pdf");
  });

  it("keeps a file uploaded before the detail arrived, also when that answer is older", async () => {
    let arrive = () => {};
    detail = (found) => {
      const stale = Response.json(found);
      return new Promise((resolve) => (arrive = () => resolve(stale)));
    };
    await mount(ids[0]);
    await pick("plan.pdf");
    await FakeXhr.sent[0].answer(201, file("n1", "plan.pdf", "application/pdf"));
    expect(documents()).toContain("plan.pdf");
    await act(async () => arrive());
    await settle();
    expect(documents()).toContain("minutes.pdf");
    expect(documents()).toContain("plan.pdf");
  });

  it("shows an uploaded file when the detail could not be read", async () => {
    detail = async () => Response.json({ error: "Broken" }, { status: 500 });
    await mount(ids[0]);
    await pick("plan.pdf");
    await FakeXhr.sent[0].answer(201, file("n1", "plan.pdf", "application/pdf"));
    expect(documents()).toContain("plan.pdf");
  });

  it("reports a file that cannot be opened as a failure", async () => {
    await mount(ids[0]);
    vi.stubGlobal("fetch", async () => new Response("", { status: 500 }));
    await press(named("files.open", "minutes.pdf"));
    expect(host.querySelector("[role=alert] .ui-toast")?.textContent).toContain(t("files.openFailed"));
  });

  it("hands a PDF's path to the Android app when it listens, and saves nothing itself", async () => {
    await mount(ids[0]);
    const postMessage = vi.fn();
    vi.stubGlobal("duomoPdf", { postMessage });
    const read = calls.length;
    await press(named("files.open", "minutes.pdf"));
    expect(postMessage).toHaveBeenCalledWith(`/listings/${ids[0]}/attachments/d1`);
    expect(calls).toHaveLength(read);
    expect(made).toBe(1);
  });

  it("hands a PDF's path to the iOS app's message handler", async () => {
    await mount(ids[0]);
    const postMessage = vi.fn();
    vi.stubGlobal("webkit", { messageHandlers: { duomoPdf: { postMessage } } });
    const read = calls.length;
    await press(named("files.open", "minutes.pdf"));
    expect(postMessage).toHaveBeenCalledWith(`/listings/${ids[0]}/attachments/d1`);
    expect(calls).toHaveLength(read);
    expect(made).toBe(1);
  });

  it("releases its object URLs on unmount", async () => {
    await mount(ids[0]);
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await press(named("files.open", "minutes.pdf"));
    expect(click).toHaveBeenCalledOnce();
    expect(made).toBe(2);
    await go(ids[1]);
    expect(revoke.mock.calls.map(([url]) => url).sort()).toEqual(["blob:1", "blob:2"]);
    click.mockRestore();
  });

  it("renames and deletes without reading the list again", async () => {
    await mount(ids[0]);
    const lists = () => calls.filter((call) => call.url === "/listings").length;
    const before = lists();
    await press(named("files.rename", "minutes.pdf"));
    const input = document.querySelector<HTMLInputElement>(".lp-rename input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "owners.pdf");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press(document.querySelector<HTMLButtonElement>(".lp-rename button[type=submit]"));
    expect(documents()).toContain("owners.pdf");

    await press(named("files.delete", "owners.pdf"));
    expect(document.querySelector("[role=dialog]")?.textContent).toContain("owners.pdf");
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
    await press(document.querySelector<HTMLButtonElement>(".ui-dialog .ui-button-danger"));
    expect(documents()).toBe("");
    expect(lists()).toBe(before);
  });
});

describe("a photo before its upload", () => {
  const photo = () => new File(["x"], "IMG_1.png", { type: "image/png" });
  const bitmap = (width: number, height: number) => vi.fn(async () => ({ width, height, close: vi.fn() }));

  function canvas() {
    const context = { fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    return vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, done) {
      done(new Blob([`${this.width}x${this.height}`]));
    });
  }

  // The hooks above mount nothing here.
  beforeEach(() => {
    host = document.createElement("div");
    root = createRoot(host);
  });
  afterEach(() => vi.restoreAllMocks());

  it("scales a large one down to a JPEG and keeps the orientation", async () => {
    const decode = bitmap(4000, 3000);
    vi.stubGlobal("createImageBitmap", decode);
    const encode = canvas();
    const prepared = await preparePhoto(photo());
    expect(prepared).toMatchObject({ name: "IMG_1.jpg", type: "image/jpeg" });
    expect(await prepared.body.text()).toBe(`${PHOTO_MAX_SIDE}x1920`);
    expect(decode).toHaveBeenCalledWith(expect.anything(), { imageOrientation: "from-image" });
    expect(encode).toHaveBeenCalledWith(expect.any(Function), "image/jpeg", 0.85);
  });

  it("sends a small one, and one the browser cannot decode, as it is", async () => {
    const original = photo();
    vi.stubGlobal("createImageBitmap", bitmap(PHOTO_MAX_SIDE, 100));
    expect((await preparePhoto(original)).body).toBe(original);
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("no")));
    expect((await preparePhoto(original)).body).toBe(original);
  });
});
