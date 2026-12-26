/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { uploadAttachment, type Attachment } from "../../web/src/api";
import { t } from "../../web/src/i18n";
import { followImage } from "../../web/src/images";
import { preparePhoto } from "../../web/src/photos";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const file = (id: string, name: string, mime: string, bytes = 500): Attachment => ({ id, name, mime, bytes, createdAt: "2026-01-02T00:00:00.000Z" });

function row(id: string, attachments: Attachment[]) {
  const listing = {
    source: "manual", sourceUrl: "", externalId: null, title: "Home", offer: "buy", priceEur: 350000, livingAreaM2: 100,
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
  status = 0;
  responseText = "";
  upload: { onprogress?: (event: unknown) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  open() {}
  setRequestHeader() {}
  send() {
    FakeXhr.sent.push(this);
  }
}

let host: HTMLDivElement;
let root: Root;
let run = 0;
let id = "";
/** Answers for a single attachment, by method. */
let attachment: (method: string) => Promise<Response>;
const revoke = vi.fn();

beforeEach(() => {
  id = `f${++run}`;
  FakeXhr.sent = [];
  revoke.mockReset();
  attachment = async () => new Response("bytes");
  localStorage.setItem("duomo.token", "secret");
  sessionStorage.clear();
  const found = row(id, [file("p1", "kitchen.jpg", "image/jpeg"), file("p2", "bath.jpg", "image/jpeg"), file("d1", "minutes.pdf", "application/pdf")]);
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  let made = 0;
  URL.createObjectURL = vi.fn(() => `blob:${++made}`);
  URL.revokeObjectURL = revoke;
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    if (path.includes("/attachments/")) return attachment(init?.method ?? "GET");
    return Response.json(
      path === `/listings/${id}` ? found
        : path === "/listings" ? [{ ...found, attachments: null, descriptionFindings: null }]
        : path === "/assumptions" ? { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null }
        : path === "/ai/settings" ? null
        : { mode: "token" },
    );
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

async function mount() {
  window.location.hash = `#/listing/${id}/visit`;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<App />));
  await settle();
}

const named = (action: "files.retry" | "files.dismiss" | "files.rename" | "files.delete" | "files.open", name: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${t("files.named", { action: t(action), name })}"]`);
const press = async (element: HTMLElement | null | undefined) => {
  await act(async () => element!.click());
  await settle();
};
const button = (text: string, within = "body") =>
  [...document.querySelectorAll<HTMLButtonElement>(`${within} button`)].find((item) => item.textContent === text);
const dialog = () => document.querySelector("[role=dialog]");
const section = () => host.querySelector<HTMLElement>(".lp-files")!;
const toast = () => host.querySelector("[role=alert] .ui-toast");

async function type(value: string) {
  const input = document.querySelector<HTMLInputElement>(".lp-rename input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function drag(kind: "dragover" | "dragleave" | "drop", types: string[], files: File[] = [], relatedTarget: Node | null = null) {
  const event = new MouseEvent(kind, { bubbles: true, cancelable: true, relatedTarget });
  Object.defineProperty(event, "dataTransfer", { value: { types, files } });
  await act(async () => void section().dispatchEvent(event));
  await settle();
  return event.defaultPrevented;
}

describe("our files, dragged in", () => {
  it("takes dropped files and leaves other drags alone", async () => {
    await mount();
    expect(await drag("dragover", ["text/plain"])).toBe(false);
    expect(await drag("drop", ["text/plain"])).toBe(false);
    expect(await drag("dragover", ["Files"])).toBe(true);
    expect(section().classList.contains("dragging")).toBe(true);
    await drag("dragleave", ["Files"], [], section().querySelector("h3"));
    expect(section().classList.contains("dragging")).toBe(true);
    await drag("dragleave", ["Files"]);
    expect(section().classList.contains("dragging")).toBe(false);
    await drag("dragover", ["Files"]);
    expect(await drag("drop", ["Files"], [new File(["x"], "plan.pdf", { type: "application/pdf" })])).toBe(true);
    expect(section().classList.contains("dragging")).toBe(false);
    expect(FakeXhr.sent).toHaveLength(1);
  });

  it("uploads nothing when the picker gives no file", async () => {
    await mount();
    const input = host.querySelector<HTMLInputElement>("input[type=file]")!;
    for (const files of [null, []]) {
      Object.defineProperty(input, "files", { configurable: true, value: files });
      await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
    }
    expect(FakeXhr.sent).toHaveLength(0);
    expect(section().querySelector(`ul[aria-label="${t("files.uploads")}"]`)).toBeNull();
  });

  it("shows progress and dismisses a failed upload", async () => {
    await mount();
    await drag("drop", ["Files"], [new File(["x"], "plan.pdf", { type: "application/pdf" })]);
    await act(async () => FakeXhr.sent[0].upload.onprogress!({ lengthComputable: true, loaded: 1, total: 4 }));
    await act(async () => FakeXhr.sent[0].upload.onprogress!({ lengthComputable: false, loaded: 2, total: 0 }));
    expect(section().querySelector("progress")!.value).toBe(0.25);
    await act(async () => FakeXhr.sent[0].onerror!());
    expect(section().textContent).toContain(t("files.uploadFailed"));
    await press(named("files.dismiss", "plan.pdf"));
    expect(section().textContent).not.toContain("plan.pdf");
  });
});

describe("our files, viewed and saved", () => {
  it("steps through the photos in the lightbox and closes it", async () => {
    await mount();
    await press(section().querySelector<HTMLButtonElement>('button[aria-label="kitchen.jpg"]'));
    await press(button(t("gallery.next"), ".lightbox"));
    expect(document.querySelector(".lightbox figcaption")!.textContent).toContain("bath.jpg");
    await press(button(t("gallery.previous"), ".lightbox"));
    expect(document.querySelector(".lightbox figcaption")!.textContent).toContain("kitchen.jpg");
    await press(button(t("gallery.close"), ".lightbox"));
    expect(document.querySelector(".lightbox")).toBeNull();
  });

  it("releases a saved file's URL after a while", async () => {
    await mount();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.useFakeTimers();
    await act(async () => named("files.open", "minutes.pdf")!.click());
    await act(async () => vi.advanceTimersByTimeAsync(0));
    const url = vi.mocked(URL.createObjectURL).mock.results.at(-1)!.value as string;
    expect(revoke).not.toHaveBeenCalledWith(url);
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(revoke).toHaveBeenCalledWith(url);
  });

  it("saves nothing when the listing was left while the file loaded", async () => {
    await mount();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    let arrive = () => {};
    attachment = () => new Promise((resolve) => (arrive = () => resolve(new Response("bytes"))));
    await press(named("files.open", "minutes.pdf"));
    await act(async () => {
      window.location.hash = "#/settings";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await act(async () => arrive());
    await settle();
    expect(click).not.toHaveBeenCalled();
    expect(toast()).toBeNull();
  });
});

describe("our files, renamed and deleted", () => {
  it("offers a retry when a rename fails", async () => {
    await mount();
    attachment = async () => new Response("", { status: 500 });
    await press(named("files.rename", "kitchen.jpg"));
    await type("oven.jpg");
    await press(document.querySelector<HTMLButtonElement>(".lp-rename button[type=submit]"));
    expect(toast()).not.toBeNull();
    attachment = async () => Response.json(file("p1", "oven.jpg", "image/jpeg"));
    await press(toast()!.querySelector("button"));
    expect(section().textContent).toContain("oven.jpg");
  });

  it("changes nothing when a dialog is left, or the name stays", async () => {
    await mount();
    const methods: string[] = [];
    attachment = async (method) => (methods.push(method), new Response("bytes"));
    await press(named("files.rename", "minutes.pdf"));
    await press(document.querySelector<HTMLButtonElement>(".lp-rename button[type=submit]"));
    await press(named("files.rename", "minutes.pdf"));
    await press(button(t("files.cancel"), "[role=dialog]"));
    await press(named("files.rename", "minutes.pdf"));
    await press(document.querySelector<HTMLElement>(".ui-close"));
    await press(named("files.delete", "bath.jpg"));
    await press(button(t("files.cancel"), "[role=dialog]"));
    await press(named("files.delete", "bath.jpg"));
    await press(document.querySelector<HTMLElement>(".ui-close"));
    expect(dialog()).toBeNull();
    expect(methods.filter((method) => method !== "GET")).toEqual([]);
  });

  it("offers a retry when a delete fails, and counts a file already gone as deleted", async () => {
    await mount();
    attachment = async () => new Response("", { status: 500 });
    await press(named("files.delete", "minutes.pdf"));
    await press(button(t("files.delete"), "[role=dialog]"));
    expect(section().textContent).toContain("minutes.pdf");
    attachment = async () => Response.json({ error: "Not found" }, { status: 404 });
    await press(toast()!.querySelector("button"));
    expect(section().textContent).not.toContain("minutes.pdf");
  });
});

describe("the parts below", () => {
  // The hooks above mount nothing here.
  beforeEach(() => {
    host = document.createElement("div");
    root = createRoot(host);
  });

  it("reports a page from a proxy as a failed upload", async () => {
    const sent = uploadAttachment("secret", "x", { body: new Blob(["x"]), name: "a", type: "" }, () => {});
    Object.assign(FakeXhr.sent[0], { status: 502, responseText: "<html>" });
    FakeXhr.sent[0].onload!();
    await expect(sent).rejects.toMatchObject({ status: 502 });
  });

  it("calls a file of the household's own gone when it cannot be read", async () => {
    attachment = async () => new Response("", { status: 404 });
    const show = vi.fn();
    const image = followImage({ url: "", copyPath: `/listings/x/attachments/gone${run}` }, "secret", show);
    await settle();
    expect(show).toHaveBeenCalledWith("gone");
    image.release();
  });

  it("sends the original when the browser cannot draw or encode", async () => {
    const original = new File(["x"], "IMG.jpg", { type: "image/jpeg" });
    vi.stubGlobal("createImageBitmap", async () => ({ width: 4000, height: 3000, close: () => {} }));
    const context = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    expect((await preparePhoto(original)).body).toBe(original);
    context.mockReturnValue({ fillRect: () => {}, drawImage: () => {} } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(null));
    expect((await preparePhoto(original)).body).toBe(original);
  });
});

describe("our photos that could not be read", () => {
  it("share one retry outside the thumbnail buttons, which reads them again without opening the viewer", async () => {
    attachment = async () => new Response("", { status: 500 });
    await mount();
    await settle();
    expect(section().querySelector("button button")).toBeNull();
    expect(section().querySelectorAll(".load-failed")).toHaveLength(1);
    attachment = async () => new Response("bytes");
    await press(button(t("unreachable.retry"), ".lp-files .load-failed"));
    expect(section().querySelectorAll(".lp-photos img")).toHaveLength(2);
    expect(section().querySelector(".load-failed")).toBeNull();
    expect(document.querySelector(".lightbox")).toBeNull();
  });
});

describe("the closed checklist", () => {
  it("does not mark the Visit tab busy, as it asks for nothing", async () => {
    await mount();
    expect(host.querySelector(".cl")).not.toBeNull();
    expect(host.querySelector('.cl [aria-busy="true"]')).toBeNull();
  });
});
