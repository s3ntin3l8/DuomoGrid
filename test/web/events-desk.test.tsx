/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { berlinInstant, berlinInputs } from "../../web/src/berlin";
import { eventSoon } from "../../web/src/format";
import { t } from "../../web/src/i18n";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The device is in New York; every time on screen is still Berlin's. */
const zone = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "America/New_York";
});
afterAll(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

type Event = Record<string, unknown> & { id: string; kind: string; startsAt: string; allDay: boolean };

const listing = {
  source: "manual", sourceUrl: "", externalId: null, title: "Home a", offer: "buy", priceEur: 350000, livingAreaM2: 100,
  city: "Darmstadt", street: "Musterweg 4", state: "HE", propertyType: "apartment", features: [], images: [], details: [],
} as unknown as ListingInput;

let events: Event[];
let writes: { method: string; path: string; body?: Record<string, unknown> }[];
let refuse: string | null;
let status: string;
let reads: string[];

const row = (full: boolean) => ({
  id: "a", status, notes: "", coverUrl: null, coverCopyPath: null, updatedAt: "2027-01-01", listing,
  analysis: analyze(listing, DEFAULT_ASSUMPTIONS, { nowYear: 2027 }),
  cohort: { count: 1, medianEurPerM2: null, deltaPct: null },
  rentComparison: null, maxOffer: null, bodenrichtwert: null, districtSaleBand: null, observations: [], offer: null,
  descriptionFindings: full ? { items: [], renovatedYear: null, heatingReplacedYear: null } : null,
  priceHistory: { points: [], totalChangeEur: 0, totalChangePct: 0, reductions: 0, increases: 0, daysOnMarket: 0 },
  events: full ? events : null,
  nextEvent: events[0] ?? null,
});

async function server(path: string, init?: RequestInit) {
  const method = init?.method ?? "GET";
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
  if (method !== "GET") writes.push({ method, path, body });
  const json = (value: unknown, code = 200) => new Response(JSON.stringify(value), { status: code });
  if (refuse && method !== "GET") return json({ error: refuse }, 400);
  const eventId = /\/events\/(.+)$/.exec(path)?.[1];
  if (method === "POST") {
    const added = { id: `e${writes.length}`, listingId: "a", title: null, durationMinutes: null, note: "", ...body } as unknown as Event;
    events = [...events, added];
    return json(added, 201);
  }
  if (method === "DELETE") {
    events = events.filter((event) => event.id !== eventId);
    return json({ deleted: true });
  }
  if (method === "PATCH" && eventId) {
    events = events.map((event) => (event.id === eventId ? ({ ...event, ...body } as Event) : event));
    return json(events.find((event) => event.id === eventId));
  }
  if (method === "PATCH") {
    status = String(body?.status);
    return json(row(true));
  }
  if (path === "/listings") return json([row(false)]);
  if (path === "/listings/a") return json(row(true));
  if (path.startsWith("/events?")) {
    reads.push(path);
    return json(events.map((event) => ({ ...event, listingId: "a", listingTitle: "Home a", city: "Darmstadt", street: "Musterweg 4" })));
  }
  if (path === "/assumptions") return json({ assumptions: DEFAULT_ASSUMPTIONS, states: [], market: null, suggestions: null });
  if (path === "/ai/settings") return json(null);
  return json({ mode: "token" });
}

let host: HTMLDivElement;
let root: Root;

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function mount(hash: string) {
  window.history.replaceState(null, "", hash);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => {
    root.render(<App />);
    await settle();
  });
}

const click = (element: Element | null | undefined) =>
  act(async () => {
    if (!element) throw new Error("Nothing to click");
    (element as HTMLElement).click();
    await settle();
  });

const button = (label: string, within: ParentNode = document.body) =>
  [...within.querySelectorAll("button")].find((found) => found.textContent === label);
const form = () => host.querySelector<HTMLFormElement>(".ev-form")!;
const field = (name: string) => form().querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const note = () => form().querySelector("textarea")!;
const items = () => [...host.querySelectorAll(".ev-item")];

/** React watches the native setter, not the property. */
const type = (element: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });

const submit = () => click(form().querySelector('button[type="submit"]'));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-02T09:00:00Z"));
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  events = [];
  writes = [];
  reads = [];
  refuse = null;
  status = "open";
  vi.stubGlobal("fetch", server);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("viewings and deadlines of a listing", () => {
  it.each([
    ["summer", "2027-07-10", "2027-07-10T12:30:00.000Z"],
    ["winter", "2027-01-09", "2027-01-09T13:30:00.000Z"],
  ])("sends 14:30 in Berlin as UTC and shows 14:30 again, in %s", async (_season, date, utc) => {
    expect(new Date("2027-01-09T12:00:00Z").getTimezoneOffset()).toBe(300);
    await mount("#/listing/a/visit");
    await type(field("date"), date);
    await type(field("time"), "14:30");
    await type(field("duration"), "45");
    await submit();
    expect(writes[0]).toEqual({
      method: "POST",
      path: "/listings/a/events",
      body: { kind: "viewing", startsAt: utc, allDay: false, durationMinutes: 45, note: "" },
    });
    expect(items()[0]?.textContent).toContain("14:30");
    expect(field("date").value).toBe("");
    await click(button(t("events.edit")));
    expect(field("date").value).toBe(date);
    expect(field("time").value).toBe("14:30");
  });

  it("adds an all-day event without a time", async () => {
    await mount("#/listing/a/visit");
    await type(field("date"), "2027-01-09");
    await type(note(), "Bring the papers");
    await submit();
    expect(writes[0]?.body).toEqual({ kind: "viewing", startsAt: "2027-01-09", allDay: true, durationMinutes: null, note: "Bring the papers" });
    expect(items()[0]?.textContent).toContain(t("events.allDay"));
    expect(items()[0]?.textContent).toContain("9 Jan");
  });

  it("edits an entry", async () => {
    events = [{ id: "e1", kind: "viewing", startsAt: "2027-01-09T13:30:00.000Z", allDay: false, durationMinutes: 30, note: "", title: null }];
    await mount("#/listing/a/visit");
    await click(button(t("events.edit")));
    await type(field("time"), "");
    await submit();
    expect(writes[0]).toEqual({
      method: "PATCH",
      path: "/listings/a/events/e1",
      body: { kind: "viewing", startsAt: "2027-01-09", allDay: true, durationMinutes: null, note: "" },
    });
    expect(items()[0]?.textContent).toContain(t("events.allDay"));
  });

  it("deletes only after a confirmation", async () => {
    events = [{ id: "e1", kind: "deadline", startsAt: "2027-01-09", allDay: true, durationMinutes: null, note: "", title: null }];
    await mount("#/listing/a/visit");
    await click(button(t("events.delete"), items()[0]));
    expect(writes).toEqual([]);
    const dialog = document.querySelector('[role="dialog"]')!;
    await click(button(t("events.delete"), dialog));
    expect(writes).toEqual([{ method: "DELETE", path: "/listings/a/events/e1" }]);
    expect(items()).toEqual([]);
    expect(host.textContent).toContain(t("events.none"));
    expect(host.querySelector(".lp-next")).toBeNull();
  });

  it.each(["escape", "keep"])("deletes nothing when the confirmation is left by %s", async (way) => {
    events = [{ id: "e1", kind: "deadline", startsAt: "2027-01-09", allDay: true, durationMinutes: null, note: "", title: null }];
    await mount("#/listing/a/visit");
    await click(button(t("events.delete"), items()[0]));
    const dialog = document.querySelector('[role="dialog"]')!;
    if (way === "keep") await click(button(t("events.keep"), dialog));
    else await act(async () => { dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await settle(); });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(writes).toEqual([]);
    expect(items()).toHaveLength(1);
  });

  it("repeats a refused deletion, and then empties the form that was editing the entry", async () => {
    events = [{ id: "e1", kind: "deadline", startsAt: "2027-01-09", allDay: true, durationMinutes: null, note: "Sign", title: null }];
    await mount("#/listing/a/visit");
    await click(button(t("events.edit")));
    expect(note().value).toBe("Sign");
    refuse = "No";
    await click(button(t("events.delete"), items()[0]));
    await click(button(t("events.delete"), document.querySelector('[role="dialog"]')!));
    expect(items()).toHaveLength(1);
    expect(note().value).toBe("Sign");
    refuse = null;
    await click(button(t("toast.retry")));
    expect(items()).toEqual([]);
    expect(note().value).toBe("");
    expect(button(t("events.cancel"))).toBeUndefined();
  });

  it("keeps what was typed when the server refuses", async () => {
    await mount("#/listing/a/visit");
    refuse = "Duration must be 5 to 1440 minutes, or empty.";
    await type(field("date"), "2027-01-09");
    await type(field("time"), "14:30");
    await type(field("duration"), "2");
    await type(note(), "Ask for Frau Lehmann");
    await submit();
    expect(form().querySelector('[role="alert"]')?.textContent).toBe(refuse);
    expect([field("date").value, field("time").value, field("duration").value, note().value]).toEqual([
      "2027-01-09", "14:30", "2", "Ask for Frau Lehmann",
    ]);
    expect(items()).toEqual([]);
  });

  it("refuses a time that the clocks skip", async () => {
    await mount("#/listing/a/visit");
    await type(field("date"), "2027-03-28");
    await type(field("time"), "02:30");
    await submit();
    expect(form().querySelector('[role="alert"]')?.textContent).toBe(t("events.noSuchTime", { time: "02:30" }));
    expect(writes).toEqual([]);
  });

  it("offers the Visit status after a viewing, and only sets it on a press", async () => {
    await mount("#/listing/a/visit");
    expect(button(t("events.setVisit"))).toBeUndefined();
    await type(field("date"), "2027-01-09");
    await submit();
    expect(writes).toHaveLength(1);
    await click(button(t("events.setVisit")));
    expect(writes[1]).toEqual({ method: "PATCH", path: "/listings/a", body: { status: "visit" } });
    expect(button(t("events.setVisit"))).toBeUndefined();
  });
});

describe("what is coming up", () => {
  it("is reached from the shortlist and lists the events by day", async () => {
    events = [
      { id: "e1", kind: "viewing", startsAt: "2027-01-02T13:30:00.000Z", allDay: false, durationMinutes: null, note: "", title: null },
      { id: "e2", kind: "deadline", startsAt: "2027-01-03", allDay: true, durationMinutes: null, note: "", title: null },
    ];
    await mount("#/");
    const entry = host.querySelector<HTMLAnchorElement>(".sl-upcoming")!;
    expect(entry.textContent).toBe(t("upcoming.button", { count: 2 }));
    act(() => root.unmount());
    host.remove();
    await mount("#/upcoming");
    // Only what is still to come is asked for, not everything since midnight.
    expect(reads.at(-1)).toBe(`/events?from=${encodeURIComponent("2027-01-02T09:00:00.000Z")}`);
    const page = host.querySelector(".up")!;
    expect([...page.querySelectorAll("h2")].map((heading) => heading.textContent)).toEqual([t("upcoming.today"), t("upcoming.tomorrow")]);
    expect(page.querySelector(".up-time")?.textContent).toBe("14:30");
    expect(page.querySelector(".up-open")?.getAttribute("href")).toBe("#/listing/a/visit");
    const maps = page.querySelectorAll<HTMLAnchorElement>(".up-map");
    expect(maps).toHaveLength(1);
    expect(maps[0]?.href).toBe("https://www.openstreetmap.org/search?query=Musterweg%204%2C%20Darmstadt");
    expect(maps[0]?.rel).toBe("noreferrer");
  });
});

describe("Berlin time", () => {
  const now = Date.parse("2027-01-02T09:00:00Z");

  it("takes the first of a time that comes twice", () => {
    expect(berlinInstant("2027-10-31", "02:30")).toBe("2027-10-31T00:30:00.000Z");
    expect(berlinInputs("2027-10-31T01:30:00.000Z")).toEqual({ date: "2027-10-31", time: "02:30" });
  });

  it("says when the next event is, briefly", () => {
    const soon = (kind: string, startsAt: string, allDay = true) => eventSoon({ kind, startsAt, allDay }, now);
    expect(soon("viewing", "2027-01-02T13:30:00Z", false)).toBe("Sat 14:30");
    expect(soon("viewing", "2027-01-05")).toBe("Tue");
    expect(soon("viewing", "2027-02-05")).toContain("5 Feb");
    expect(soon("deadline", "2027-01-02")).toBe(t("row.today"));
    expect(soon("deadline", "2027-01-03")).toBe(t("row.tomorrow"));
    expect(soon("deadline", "2027-01-05")).toBe("in 3 days");
  });
});

describe("the read after an event was written", () => {
  it.each([
    ["before", ["GET", "PATCH"]],
    ["after", ["PATCH", "GET"]],
  ])("keeps what a later save returned, answering %s it", async (_order, order) => {
    await mount("#/listing/a/visit");
    const release: Record<string, () => void> = {};
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
      const response = await server(path, init);
      if (path === "/listings/a") {
        await new Promise<void>((resolve) => {
          release[init?.method ?? "GET"] = resolve;
        });
      }
      return response;
    });
    await type(field("date"), "2027-01-09");
    await submit();
    events = [...events, { id: "other", kind: "viewing", startsAt: "2027-01-10", allDay: true, durationMinutes: null, note: "Other device", title: null }];
    await click(button(t("events.setVisit")));
    for (const method of order) {
      await act(async () => {
        release[method]!();
        await settle();
      });
    }
    expect(items()).toHaveLength(2);
    expect(host.textContent).toContain("Other device");
  });
});

/** Holds the answers of the given requests, each as the server saw things when it was asked. */
function holdAnswers(holds: (method: string, path: string) => boolean) {
  const held: { method: string; release: () => Promise<void> }[] = [];
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const response = await server(path, init);
    if (holds(method, path)) {
      await new Promise<void>((resolve) => {
        held.push({
          method,
          release: () =>
            act(async () => {
              resolve();
              await settle();
            }),
        });
      });
    }
    return response;
  });
  return held;
}

const elsewhere = () => {
  events = [...events, { id: "other", kind: "viewing", startsAt: "2027-01-10", allDay: true, durationMinutes: null, note: "Other device", title: null }];
};

async function add(date: string) {
  await type(field("date"), date);
  await submit();
}

describe("a status saved before an event was written", () => {
  it.each([
    ["the event read first", [1, 0]],
    ["the status save first", [0, 1]],
  ])("keeps the newer viewings with %s", async (_order, order) => {
    await mount("#/listing/a/visit");
    await add("2027-01-09");
    const held = holdAnswers((_method, path) => path === "/listings/a");
    await click(button(t("events.setVisit")));
    elsewhere();
    await add("2027-01-11");
    for (const index of order) await held[index]!.release();
    expect(items()).toHaveLength(3);
    expect(host.textContent).toContain("Other device");
  });
});

describe("a superseded event read", () => {
  it("does not make the desk drop the reload of what changed elsewhere", async () => {
    await mount("#/listing/a/visit");
    const held = holdAnswers((method, path) => method === "GET" && path === "/listings/a");
    await add("2027-01-09");
    await add("2027-01-11");
    status = "offer";
    vi.setSystemTime(new Date("2027-01-02T09:01:00Z"));
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await settle();
    });
    expect(held).toHaveLength(3);
    for (const index of [0, 2, 1]) await held[index]!.release();
    expect(button(t("status.offer"))?.getAttribute("aria-pressed")).toBe("true");
    expect(items()).toHaveLength(2);
  });
});

describe("a first detail read that answers after a viewing was added", () => {
  it("keeps the next viewing on the verdict card", async () => {
    const release: (() => void)[] = [];
    let details = 0;
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
      const response = await server(path, init);
      if (path !== "/listings/a") return response;
      if (++details > 1) return new Response(JSON.stringify({ error: "Busy." }), { status: 500 });
      await new Promise<void>((resolve) => release.push(resolve));
      return response;
    });
    await mount("#/listing/a/visit");
    await add("2027-01-09");
    await act(async () => {
      release[0]!();
      await settle();
    });
    expect(items()).toHaveLength(1);
    expect(host.querySelector(".lp-next")).not.toBeNull();
  });
});
