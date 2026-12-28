/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../web/src/App";
import { t } from "../../web/src/i18n";
import { analyze } from "../../src/domain/analyze.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";
import { APP_WAIT } from "./app-wait";

vi.mock("../../web/src/Map", () => ({ ListingMap: () => <div /> }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Value = "like" | "unsure" | "no";
type Said = { id: string; personId: string; body: string; createdAt: string; updatedAt: string };

const at = "2026-10-01T09:00:00.000Z";
let people: { id: string; name: string; login: null }[];
let reactions: { personId: string; value: Value; updatedAt: string }[];
let comments: Said[];
let title: string;
let status: string;
let district: string;
let city: string;
/** Calls such as "GET /listings" whose answer waits for `release`. */
let holding: Set<string>;
let held: (() => void)[];
let persons: (string | undefined)[];
let authors: (string | undefined)[];
let updatedAt: string;
let land: { status: string; zone?: string; eurPerM2?: number; stichtag?: string } | null;
let failing: boolean;
let removed: boolean;
/** A second listing, "b", which has no land value. */
let other: boolean;
/** The server's revision of ratings and comments, and the state it counts. */
let revision: number;
let counted: string;

/** A test changes `reactions` or `comments` as another device would, which raises the revision as the server does. */
function revisionNow() {
  const state = JSON.stringify([reactions, comments]);
  if (state !== counted) revision += 1;
  counted = state;
  return revision;
}
let sent: { call: string; body: unknown }[];
let host: HTMLDivElement;
let root: Root;

const listing = () =>
  ({
    source: "manual", sourceUrl: "", externalId: null, title, offer: "buy", priceEur: 300000, livingAreaM2: 90,
    city, district, state: "SN", propertyType: "apartment", features: [], images: [], details: [],
  }) as unknown as ListingInput;

function row(full: boolean) {
  return {
    id: "a", status, notes: "", offer: null, passReason: null, nextEvent: null, coverUrl: null, coverCopyPath: null,
    createdAt: at, updatedAt, listing: listing(), analysis: analyze(listing(), DEFAULT_ASSUMPTIONS, { nowYear: 2026 }),
    cohort: { count: 1, medianEurPerM2: null, deltaPct: null }, rentComparison: null, maxOffer: null, bodenrichtwert: land,
    districtSaleBand: null, observations: [], events: full ? [] : null, attachments: full ? [] : null, attachmentCount: 0,
    descriptionFindings: full ? { items: [], renovatedYear: null, heatingReplacedYear: null } : null,
    reactions, comments: full ? comments : null, commentCount: comments.length, opinionRevision: revisionNow(),
    priceHistory: { points: [], totalChangeEur: null, totalChangePct: null, reductions: 0, increases: 0, daysOnMarket: 1, lastChangeAt: null, startedBasis: "saved", startedAt: at },
  };
}

/** The server as far as these tests ask it. */
function answer(address: string, method: string, person: string | undefined, body: { value?: Value | null; body?: string }) {
  const path = address.split("?")[0]!;
  if (path === "/people" && method === "GET") return { people, me: person ? { id: person, basis: "device" } : null, proxyLogin: null };
  const second = (full: boolean) => ({ ...row(full), id: "b", bodenrichtwert: { status: "unknown" } });
  if (path === "/listings") return removed ? [] : [row(false), ...(other ? [second(false)] : [])];
  if (path === "/listings/b") return second(true);
  if (path === "/listings/a" && method === "DELETE") {
    removed = true;
    return { deleted: true };
  }
  if (path === "/listings/a" && (method === "GET" || method === "PATCH")) return row(true);
  if (path === "/listings/a/reaction") {
    const others = reactions.filter((item) => item.personId !== person);
    const reaction = body.value ? { personId: person!, value: body.value, updatedAt: at } : null;
    reactions = reaction ? [...others, reaction] : others;
    return { reaction, opinionRevision: revisionNow() };
  }
  if (path === "/listings/a/comments") {
    const comment = { id: `c${comments.length + 1}`, personId: person!, body: body.body!, createdAt: at, updatedAt: at };
    comments = [...comments, comment];
    return { ...comment, commentCount: comments.length, opinionRevision: revisionNow() };
  }
  if (path.startsWith("/listings/a/comments/")) {
    const id = path.split("/").at(-1);
    if (method === "DELETE") {
      comments = comments.filter((item) => item.id !== id);
      return { deleted: true, commentCount: comments.length, opinionRevision: revisionNow() };
    }
    comments = comments.map((item) => (item.id === id ? { ...item, body: body.body! } : item));
    return { ...comments.find((item) => item.id === id)!, opinionRevision: revisionNow() };
  }
  if (path.startsWith("/assumptions")) return { assumptions: DEFAULT_ASSUMPTIONS, states: [], market: { fetchedAt: null }, suggestions: {} };
  if (path === "/places") return { places: [] };
  if (path === "/auth/session") return { mode: "token" };
  if (path.startsWith("/ai")) return { provider: "none", configured: false };
  return [];
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function mount(hash = "#/listing/a") {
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

const go = (hash: string) =>
  act(async () => {
    window.history.replaceState(null, "", hash);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    await settle();
  });

async function type(field: HTMLTextAreaElement | HTMLInputElement, value: string) {
  await act(async () => {
    const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const button = (label: string, within: ParentNode = document.body) =>
  [...within.querySelectorAll("button")].find((found) => found.textContent === label);
const rating = () => host.querySelector(".lp-rating")!;
const rate = (label: string) => click(button(label, rating()));
const pressed = () => [...rating().querySelectorAll('[aria-pressed="true"]')].map((found) => found.textContent);
const views = () => [...rating().querySelectorAll(".lp-views li")].map((found) => found.textContent);
const marks = () => host.querySelector(".sl-opinions")?.textContent ?? "";
const section = () => host.querySelector(".lp-comments")!;
const newComment = () => section().querySelector<HTMLTextAreaElement>(":scope > form textarea")!;
const calls = (call: string) => sent.filter((item) => item.call === call);
const toast = () => document.querySelector(".ui-toaster")?.textContent ?? "";

/** The person leaves the page and comes back `seconds` after the desk was opened. */
async function comeBack(seconds: number) {
  const later = Date.now() + seconds * 1000;
  const clock = vi.spyOn(Date, "now").mockReturnValue(later);
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
  });
  clock.mockRestore();
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("duomo.token", "test-token");
  localStorage.setItem("duomo.person", "p1");
  people = [{ id: "p1", name: "Ada", login: null }, { id: "p2", name: "Ben", login: null }];
  reactions = [];
  comments = [];
  title = "Home";
  status = "open";
  updatedAt = at;
  failing = false;
  removed = false;
  district = "West";
  city = "Leipzig";
  holding = new Set();
  held = [];
  land = null;
  other = false;
  revision = 0;
  counted = "";
  persons = [];
  authors = [];
  sent = [];
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    sent.push({ call: `${method} ${path}`, body });
    if (path === "/listings/a/reaction") persons.push(headers["x-duomo-person"]);
    if (path.startsWith("/listings/a/comments")) authors.push(headers["x-duomo-person"]);
    // The answer is made now and may only arrive later, as a slow network does.
    const response =
      failing && method !== "GET"
        ? new Response(JSON.stringify({ error: "The database is busy." }), { status: 500 })
        : new Response(JSON.stringify(answer(path, method, headers["x-duomo-person"], body)));
    if (holding.has(`${method} ${path}`)) await new Promise<void>((resolve) => held.push(resolve));
    return response;
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("rating", () => {
  it("saves a press, marks the row, and takes it back on a second press", async () => {
    await mount();
    await rate(t("rating.like"));
    expect(calls("PUT /listings/a/reaction").at(-1)!.body).toEqual({ value: "like" });
    expect(pressed()).toEqual([t("rating.like")]);
    expect(views()[0]).toBe(`Ada: ${t("rating.state.like")}`);

    await go("#/");
    expect(marks()).toContain(`A · ${t("rating.like")}`);
    await go("#/listing/a");

    await rate(t("rating.like"));
    expect(calls("PUT /listings/a/reaction").at(-1)!.body).toEqual({ value: null });
    expect(pressed()).toEqual([]);
    expect(views()[0]).toBe(`Ada: ${t("rating.state.none")}`);
    await go("#/");
    expect(marks()).toBe("");
  });

  it("restores the previous rating and shows the server's message when the save fails", async () => {
    reactions = [{ personId: "p1", value: "unsure", updatedAt: at }];
    await mount();
    failing = true;
    await rate(t("rating.no"));
    expect(pressed()).toEqual([t("rating.unsure")]);
    expect(toast()).toContain("The database is busy.");
  });

  it("tells “not rated yet” apart from “does not like it”", async () => {
    reactions = [{ personId: "p2", value: "no", updatedAt: at }];
    await mount();
    expect(views()).toEqual([`Ada: ${t("rating.state.none")}`, `Ben: ${t("rating.state.no")}`]);
    expect(t("rating.state.none")).not.toBe(t("rating.state.no"));
    // The row says it to a screen reader in the same words.
    await go("#/");
    expect([...host.querySelectorAll(".sl-opinions .ui-hidden")].map((found) => found.textContent)).toEqual([`Ben: ${t("rating.state.no")}`]);
  });

  it("marks a home both like, and one everyone likes among more", async () => {
    reactions = [{ personId: "p1", value: "like", updatedAt: at }, { personId: "p2", value: "like", updatedAt: at }];
    await mount("#/");
    expect(marks()).toContain(t("row.bothLike"));
    act(() => root.unmount());
    host.remove();
    people = [...people, { id: "p3", name: "Bea", login: null }];
    reactions = [...reactions, { personId: "p3", value: "like", updatedAt: at }];
    await mount("#/");
    expect(marks()).toContain(t("row.everyoneLikes"));
    // Two names with one first letter are told apart.
    expect(marks()).toContain(`Be · ${t("rating.like")}`);
  });

  it("asks who this is instead of saving when nobody is chosen", async () => {
    localStorage.removeItem("duomo.person");
    await mount();
    await rate(t("rating.like"));
    const dialog = document.querySelector(".ui-dialog")!;
    expect(dialog.textContent).toContain(t("people.who"));
    expect(calls("PUT /listings/a/reaction")).toHaveLength(0);
    await click(button("Ada", dialog));
    expect(document.querySelector(".ui-dialog")).toBeNull();
  });
});

describe("comments", () => {
  const theirs = { id: "c1", personId: "p2", body: "<b>x</b>\nsecond line", createdAt: at, updatedAt: at };

  it("shows the other person's words literally and without controls", async () => {
    comments = [theirs];
    reactions = [{ personId: "p2", value: "like", updatedAt: at }];
    await mount();
    expect(views()[1]).toBe(`Ben: ${t("rating.state.like")}`);
    expect(section().querySelector(".lp-comment-body")!.textContent).toBe("<b>x</b>\nsecond line");
    expect(section().querySelector("b")).toBeNull();
    expect(section().querySelector("li")!.textContent).toContain("Ben");
    expect(section().querySelectorAll("li button")).toHaveLength(0);
  });

  it("adds, edits and deletes one's own, with the count on the row", async () => {
    comments = [theirs];
    await mount();
    await type(newComment(), "Mine");
    await click(button(t("comments.add"), section()));
    expect(newComment().value).toBe("");
    expect(section().querySelectorAll("li")).toHaveLength(2);

    await click(button(t("comments.edit"), section()));
    await type(section().querySelector<HTMLTextAreaElement>("li textarea")!, "Changed");
    await click(button(t("comments.save"), section()));
    expect(section().textContent).toContain("Changed");

    await go("#/");
    expect(marks()).toContain("2 comments");
    await go("#/listing/a");
    await click(button(t("comments.delete"), section()));
    await click(button(t("comments.delete"), document.querySelector(".ui-dialog")!));
    expect(section().querySelectorAll("li")).toHaveLength(1);
  });

  it("keeps what was typed when the save fails", async () => {
    await mount();
    failing = true;
    await type(newComment(), "Keep me");
    await click(button(t("comments.add"), section()));
    expect(newComment().value).toBe("Keep me");
    expect(toast()).toContain("The database is busy.");
  });
});

describe("coming back to the page", () => {
  const theirs = { id: "c1", personId: "p2", body: "Nice balcony", createdAt: at, updatedAt: at };

  it("reads the list and the open listing again after 30 seconds, once", async () => {
    await mount();
    await comeBack(10);
    expect(calls("GET /listings")).toHaveLength(1);
    comments = [theirs];
    reactions = [{ personId: "p2", value: "like", updatedAt: at }];
    const details = calls("GET /listings/a").length;
    await comeBack(31);
    await comeBack(45);
    expect(calls("GET /listings")).toHaveLength(2);
    expect(calls("GET /listings/a")).toHaveLength(details + 1);
    expect(section().textContent).toContain("Nice balcony");
    expect(views()[1]).toBe(`Ben: ${t("rating.state.like")}`);
  });

  it("does nothing while a field has the focus, and the draft survives", async () => {
    await mount();
    await type(newComment(), "Half a thought");
    newComment().focus();
    await comeBack(31);
    expect(calls("GET /listings")).toHaveLength(1);
    expect(newComment().value).toBe("Half a thought");
    newComment().blur();
    await comeBack(32);
    expect(calls("GET /listings")).toHaveLength(2);
    expect(newComment().value).toBe("Half a thought");
  });

  it("keeps an unsaved correction when the listing changed elsewhere, and sends only what was typed", async () => {
    await mount("#/listing/a/property");
    const city = () => host.querySelector<HTMLInputElement>('[name="city"]')!;
    await type(city(), "Dresden");
    title = "Renamed";
    updatedAt = "2026-10-02T09:00:00.000Z";
    await comeBack(31);
    // The listing's title, whatever its level: a tab heads itself with a heading of its own.
    expect(host.querySelector(".lp-header h1, .lp-header h2")!.textContent).toBe("Renamed");
    expect(city().value).toBe("Dresden");
    await click(button(t("correct.save")));
    expect(calls("PATCH /listings/a").at(-1)!.body).toEqual({ city: "Dresden" });
  });
});

/** Lets the answers that wait arrive. */
async function release() {
  holding.clear();
  await act(async () => {
    held.splice(0).forEach((resolve) => resolve());
    await settle();
  });
}

describe("answers that arrive late", () => {
  const mine = { id: "c1", personId: "p1", body: "First", createdAt: at, updatedAt: at };
  const editor = () => section().querySelector<HTMLTextAreaElement>("li textarea")!;
  const field = (name: string) => host.querySelector<HTMLInputElement>(`[name="${name}"]`)!;

  const RETRY = "GET /listings/a?retry=lookups";
  const published = { status: "published", zone: "Zone", eurPerM2: 900, stichtag: "2026-01-01" };
  /** Comes back with the list held, then presses Try again for the land value, with that answer held too. */
  async function retryDuringReload() {
    land = { status: "unknown" };
    await mount("#/listing/a/location");
    holding.add("GET /listings");
    await comeBack(31);
    holding.add(RETRY);
    land = published;
    await click(button(t("unreachable.retry")));
  }

  it("takes a land value retried after the reload read the detail", async () => {
    await retryDuringReload();
    holding.clear();
    await act(async () => {
      held.shift()!();
      await settle();
    });
    await release();
    expect(host.textContent).toContain("900");
  });

  it("keeps a retried land value that arrives before the older reload", async () => {
    await retryDuringReload();
    await act(async () => {
      held.pop()!();
      await settle();
    });
    expect(host.textContent).toContain("900");
    await release();
    expect(host.textContent).toContain("900");
  });

  it("keeps a correction saved while a retried land value was still on its way", async () => {
    await retryDuringReload();
    // Only the list arrives. The retried answer, made before the correction, is still on its way.
    await act(async () => {
      held.shift()!();
      await settle();
    });
    await go("#/listing/a/property");
    await type(field("city"), "Dresden");
    city = "Dresden";
    updatedAt = "2026-10-02T09:00:00.000Z";
    // The saved row is complete, so nothing asks for a newer detail by itself.
    land = null;
    await click(button(t("correct.save")));
    holding.clear();
    await act(async () => {
      held.splice(0).forEach((resolve) => resolve());
      await settle();
    });
    expect(field("city").value).toBe("Dresden");
    expect(host.textContent).not.toContain("Leipzig");
  });

  it("keeps one listing's failed land value card when another listing's older answer arrives", async () => {
    other = true;
    await retryDuringReload();
    await act(async () => {
      held.shift()!();
      await settle();
    });
    holding.delete("GET /listings");
    // A newer read shows the value while the retry is still out.
    await comeBack(62);
    expect(host.textContent).toContain("900");
    land = { status: "unknown" };
    await go("#/listing/b/location");
    expect(button(t("unreachable.retry"))).toBeDefined();
    await release();
    expect(button(t("unreachable.retry"))).toBeDefined();
  });

  it("keeps the detail of a listing opened while the list was being read", async () => {
    comments = [mine];
    await mount("#/");
    holding.add("GET /listings");
    await comeBack(31);
    await go("#/listing/a");
    await click(button(t("comments.edit"), section()));
    await type(editor(), "Still typing");
    await release();
    expect(editor().value).toBe("Still typing");
  });

  it("does not bring back a listing removed while the list was being read", async () => {
    await mount();
    holding.add("GET /listings");
    await comeBack(31);
    await click(host.querySelector(`[aria-label="${t("listing.more")}"]`));
    await click(button(t("detail.remove")));
    await click(button(t("detail.removeListing"), document.querySelector(".ui-dialog")!));
    await release();
    expect(host.querySelector(".sl-opinions")).toBeNull();
    expect(host.textContent).not.toContain("Home");
  });

  it("does not send a field changed elsewhere along with the one corrected here", async () => {
    await mount("#/listing/a/property");
    await type(field("city"), "Dresden");
    district = "East";
    updatedAt = "2026-10-02T09:00:00.000Z";
    await comeBack(31);
    await click(button(t("correct.save")));
    expect(calls("PATCH /listings/a").at(-1)!.body).toEqual({ city: "Dresden" });
  });

  it("keeps a correction whose save fails after the listing changed", async () => {
    await mount("#/listing/a/property");
    await type(field("city"), "Dresden");
    updatedAt = "2026-10-02T09:00:00.000Z";
    await comeBack(31);
    failing = true;
    holding.add("PATCH /listings/a");
    await click(button(t("correct.save")));
    expect(field("city").value).toBe("Dresden");
    await release();
    expect(field("city").value).toBe("Dresden");
  });

  it("keeps what was typed into a comment after its edit was sent", async () => {
    comments = [mine];
    await mount();
    await click(button(t("comments.edit"), section()));
    await type(editor(), "Second");
    holding.add("PATCH /listings/a/comments/c1");
    await click(button(t("comments.save"), section()));
    await type(editor(), "Second and more");
    await release();
    expect(editor().value).toBe("Second and more");
  });

  it("saves a waiting rating for the person who pressed it", async () => {
    await mount();
    holding.add("PUT /listings/a/reaction");
    await rate(t("rating.like"));
    await rate(t("rating.no"));
    localStorage.setItem("duomo.person", "p2");
    await release();
    expect(persons).toEqual(["p1", "p1"]);
  });

  it("takes the saved value as the new start of a field typed in while it was saved", async () => {
    await mount("#/listing/a/property");
    await type(field("city"), "Dresden");
    holding.add("PATCH /listings/a");
    await click(button(t("correct.save")));
    await type(field("district"), "North");
    city = "Dresden";
    await release();
    city = "Berlin";
    updatedAt = "2026-10-02T09:00:00.000Z";
    await comeBack(31);
    expect(field("city").value).toBe("Berlin");
    await click(button(t("correct.save")));
    expect(calls("PATCH /listings/a").at(-1)!.body).toEqual({ district: "North" });
  });

  it("sends a field typed back to its old value while the new one was being saved", async () => {
    await mount("#/listing/a/property");
    await type(field("city"), "Dresden");
    holding.add("PATCH /listings/a");
    await click(button(t("correct.save")));
    await type(field("city"), "Leipzig");
    await release();
    await click(button(t("correct.save")));
    expect(calls("PATCH /listings/a").at(-1)!.body).toEqual({ city: "Leipzig" });
  });

  it("keeps the text of an edit whose comment was deleted elsewhere, to post again", async () => {
    comments = [mine];
    await mount();
    await click(button(t("comments.edit"), section()));
    await type(editor(), "My longer thought");
    editor().blur();
    comments = [];
    await comeBack(31);
    const orphan = () => section().querySelector<HTMLTextAreaElement>(`[aria-label="${t("comments.unsaved")}"]`);
    expect(orphan()!.value).toBe("My longer thought");
    await click(button(t("comments.postAsNew"), section()));
    expect(calls("POST /listings/a/comments").at(-1)!.body).toEqual({ body: "My longer thought" });
    expect(orphan()).toBeNull();
  });

  it.each([
    ["full", "save"],
    ["partial", "save"],
    ["partial", "detail"],
  ])("keeps an edit of a comment deleted elsewhere, on a %s thread with the %s answering first", async (thread, first) => {
    if (thread === "full") comments = [mine];
    else holding.add("GET /listings/a");
    await mount();
    // Only the first read of the detail waits.
    holding.delete("GET /listings/a");
    if (thread === "partial") {
      await type(newComment(), mine.body);
      await click(button(t("comments.add")));
    }
    await click(button(t("comments.edit"), section()));
    await type(editor(), "My longer thought");
    holding.add(`PATCH /listings/a/comments/${comments[0]!.id}`);
    await click(button(t("comments.save"), section()));
    editor().blur();
    comments = [];
    await comeBack(31);
    // Held in the order sent: the first read of the detail, if it still waits, then the save.
    const answers = first === "save" ? held.splice(0).reverse() : held.splice(0);
    holding.clear();
    for (const answer of answers) {
      await act(async () => {
        answer();
        await settle();
      });
    }
    expect(section().querySelector<HTMLTextAreaElement>(`[aria-label="${t("comments.unsaved")}"]`)!.value).toBe("My longer thought");
  });

  it("reads only the missing detail when a listing is opened while the list is being read", async () => {
    await mount("#/");
    holding.add("GET /listings");
    await comeBack(31);
    await go("#/listing/a");
    newComment().focus();
    const details = calls("GET /listings/a").length;
    await release();
    expect(calls("GET /listings")).toHaveLength(2);
    expect(calls("GET /listings/a")).toHaveLength(details + 1);
  });

  it("keeps the typed text of a listing removed elsewhere until it is dismissed", async () => {
    await mount("#/listing/a/property");
    await type(field("city"), "Dresden");
    await type(newComment(), "Half a thought");
    removed = true;
    await comeBack(31);
    expect(host.textContent).toContain(t("app.removedElsewhere"));
    expect(field("city").value).toBe("Dresden");
    expect(newComment().value).toBe("Half a thought");
    await click(button(t("app.dismiss")));
    expect(host.querySelector(".lp-comments")).toBeNull();
    expect(host.textContent).not.toContain(t("app.removedElsewhere"));
  });

  it("saves the old value typed again after somebody else changed it", async () => {
    await mount("#/listing/a/property");
    await type(field("city"), "Dresden");
    city = "Berlin";
    updatedAt = "2026-10-02T09:00:00.000Z";
    await comeBack(31);
    await type(field("city"), "Leipzig");
    expect(field("city").value).toBe("Leipzig");
    await click(button(t("correct.save")));
    expect(calls("PATCH /listings/a").at(-1)!.body).toEqual({ city: "Leipzig" });
  });

  it("keeps the text of saves that answer after the listing was removed elsewhere", async () => {
    await mount("#/listing/a/property");
    await type(field("city"), "Dresden");
    await type(newComment(), "Half a thought");
    holding.add("PATCH /listings/a").add("POST /listings/a/comments");
    city = "Dresden";
    await click(button(t("correct.save")));
    await click(button(t("comments.add")));
    removed = true;
    await comeBack(31);
    expect(host.textContent).toContain(t("app.removedElsewhere"));
    await release();
    expect(field("city").value).toBe("Dresden");
    expect(newComment().value).toBe("");
    expect(section().querySelector(".lp-comment-body")?.textContent).toBe("Half a thought");
  });

  it("keeps a comment posted on a removed listing whose detail never arrived", async () => {
    holding.add("GET /listings/a");
    await mount();
    // Only the first read of the detail waits.
    holding.delete("GET /listings/a");
    await type(newComment(), "Half a thought");
    holding.add("POST /listings/a/comments");
    await click(button(t("comments.add")));
    removed = true;
    await comeBack(31);
    await release();
    expect(host.textContent).toContain(t("app.removedElsewhere"));
    expect(newComment().value).toBe("");
    expect(section().querySelector(".lp-comment-body")?.textContent).toBe("Half a thought");
  });

  it.each([
    ["comment", "correction"],
    ["correction", "comment"],
  ])("keeps a comment posted after a correction was sent, the %s answering first", async (first) => {
    await mount("#/listing/a/property");
    await type(field("city"), "Dresden");
    holding.add("PATCH /listings/a").add("POST /listings/a/comments");
    city = "Dresden";
    await click(button(t("correct.save")));
    await type(newComment(), "Half a thought");
    await click(button(t("comments.add")));
    removed = true;
    await comeBack(31);
    // Held in the order sent: the correction, then the comment.
    const answers = first === "comment" ? [held[1]!, held[0]!] : [held[0]!, held[1]!];
    held = [];
    holding.clear();
    for (const answer of answers) {
      await act(async () => {
        answer();
        await settle();
      });
    }
    expect(field("city").value).toBe("Dresden");
    expect(newComment().value).toBe("");
    expect(section().querySelector(".lp-comment-body")?.textContent).toBe("Half a thought");
  });

  it("offers no placing on the map for a listing removed elsewhere", async () => {
    await mount("#/listing/a/location");
    expect(button(t("map.place"))).toBeDefined();
    removed = true;
    await comeBack(31);
    expect(host.textContent).toContain(t("app.removedElsewhere"));
    expect(button(t("map.place"))).toBeUndefined();
  });
});

describe("a status changed on another device", () => {
  const changed = async (next: string, seconds: number) => {
    status = next;
    updatedAt = `2026-10-02T09:00:${seconds}.000Z`;
    await comeBack(seconds * 2);
  };
  const note = () => host.querySelector<HTMLTextAreaElement>(".lp-verdict textarea, .detail textarea")!;
  const labelled = (label: string) => host.querySelector(`[aria-label="${label}"]`);

  async function failToAddNote() {
    status = "pass";
    await mount();
    failing = true;
    await type(note(), "Too loud");
    await act(async () => {
      note().focus();
      note().blur();
      await settle();
    });
    failing = false;
  }

  it("keeps an unsaved pass note, to save from where the status is now", async () => {
    await failToAddNote();
    await changed("open", 31);
    expect(host.textContent).toContain(t("decide.unsaved"));
    expect(note().value).toBe("Too loud");
    await changed("pass", 62);
    expect(note().value).toBe("Too loud");
    await changed("visit", 93);
    await click(labelled(t("decide.saveNamed", { name: t("decide.note") })));
    expect(calls("PATCH /listings/a").at(-1)!.body).toEqual({ notes: "Too loud" });
  });

  it("lets the unsaved note be dropped", async () => {
    await failToAddNote();
    await changed("open", 31);
    await click(labelled(t("decide.discardNamed", { name: t("decide.note") })));
    expect(host.textContent).not.toContain(t("decide.unsaved"));
  });
});

describe("ratings and comments read while something else was on its way", () => {
  const theirs = { id: "c1", personId: "p2", body: "Nice balcony", createdAt: at, updatedAt: at };
  const benSpeaks = () => {
    comments = [theirs];
    reactions = [{ personId: "p2", value: "like", updatedAt: at }];
  };

  it("keeps them when an older status save answers", async () => {
    await mount();
    holding.add("PATCH /listings/a");
    await click(button(t("status.offer")));
    benSpeaks();
    await comeBack(31);
    await release();
    expect(section().textContent).toContain("Nice balcony");
    expect(views()[1]).toBe(`Ben: ${t("rating.state.like")}`);
  });

  it("reads the comments again when the older save answers after the list was read alone", async () => {
    await mount();
    holding.add("PATCH /listings/a");
    await click(button(t("status.offer")));
    benSpeaks();
    await go("#/");
    await comeBack(31);
    await release();
    expect(marks()).toContain("1 comment");
    await go("#/listing/a");
    expect(section().textContent).toContain("Nice balcony");
  });

  it("counts a comment once when the list was read before its save answered", async () => {
    await mount();
    holding.add("POST /listings/a/comments");
    await type(newComment(), "Mine");
    await click(button(t("comments.add"), section()));
    await go("#/");
    await comeBack(31);
    expect(marks()).toContain("1 comment");
    await release();
    expect(marks()).toContain("1 comment");
    expect(marks()).not.toContain("2 comments");
  });

  it("writes a comment as the person on screen, though another tab chose somebody else", async () => {
    await mount();
    localStorage.setItem("duomo.person", "p2");
    await type(newComment(), "Mine");
    await click(button(t("comments.add"), section()));
    await click(button(t("comments.edit"), section()));
    await click(button(t("comments.save"), section()));
    await click(button(t("comments.delete"), section()));
    await click(button(t("comments.delete"), document.querySelector(".ui-dialog")!));
    expect(authors).toEqual(["p1", "p1", "p1"]);
  });
});

describe("a comment read or count that could be lost", () => {
  const theirs = { id: "c0", personId: "p2", body: "Nice balcony", createdAt: at, updatedAt: at };
  const mine = { id: "c1", personId: "p1", body: "First", createdAt: at, updatedAt: at };
  /** Holds one call back from the server, and hands on what would send it there. */
  function holdBeforeServer(call: string) {
    const server = globalThis.fetch;
    let send = () => {};
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
      if (`${init?.method ?? "GET"} ${path}` === call) await new Promise<void>((resolve) => (send = resolve));
      return server(path, init);
    });
    return () =>
      act(async () => {
        send();
        await settle();
      });
  }

  it("offers to read the comments again when reading them alone fails, and keeps the field", async () => {
    await mount();
    holding.add("PATCH /listings/a");
    await click(button(t("status.offer")));
    comments = [theirs];
    await go("#/");
    await comeBack(31);
    await release();
    const server = globalThis.fetch;
    let broken = true;
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) =>
      broken && path === "/listings/a" ? new Response("{}", { status: 500 }) : server(path, init),
    );
    await go("#/listing/a");
    await type(newComment(), "Half a thought");
    expect(button(t("unreachable.retry"), section())).toBeDefined();
    broken = false;
    await click(button(t("unreachable.retry"), section()));
    expect(section().textContent).toContain("Nice balcony");
    expect(button(t("unreachable.retry"), section())).toBeUndefined();
    expect(newComment().value).toBe("Half a thought");
  });

  it.each(["before", "after"])("counts a comment the list was read %s the server took it", async (snapshot) => {
    holding.add("GET /listings/a");
    await mount();
    await type(newComment(), "Mine");
    // Held before the server has the comment, or only on the way back.
    const send = snapshot === "before" ? holdBeforeServer("POST /listings/a/comments") : null;
    if (!send) holding.add("POST /listings/a/comments");
    await click(button(t("comments.add"), section()));
    await go("#/");
    await comeBack(31);
    await (send ? send() : release());
    expect(marks()).toContain("1 comment");
    expect(marks()).not.toContain("2 comments");
  });

  it("keeps the count when a list read from before the comment answers after it", async () => {
    await mount("#/");
    holding.add("GET /listings/a").add("GET /listings");
    await go("#/listing/a");
    await type(newComment(), "Mine");
    const send = holdBeforeServer("POST /listings/a/comments");
    await click(button(t("comments.add"), section()));
    // Saving the assumptions reads the list again without waiting for anything here.
    await go("#/settings");
    await send();
    await release();
    await go("#/");
    expect(marks()).toContain("1 comment");
  });

  const bens = { id: "cb", personId: "p2", body: "Ben's thought", createdAt: at, updatedAt: at };
  const bodies = () => [...section().querySelectorAll(".lp-comment-body")].map((found) => found.textContent);

  it("does not lower the count, or lose a comment, when an older acknowledgement arrives after a reload", async () => {
    await mount();
    await type(newComment(), "Mine");
    holding.add("POST /listings/a/comments");
    await click(button(t("comments.add"), section()));
    comments = [...comments, bens];
    await go("#/");
    await comeBack(31);
    await release();
    expect(marks()).toContain("2 comments");
  });

  it("reads the thread again when somebody posted before the server took one's own", async () => {
    await mount();
    await type(newComment(), "Mine");
    const send = holdBeforeServer("POST /listings/a/comments");
    await click(button(t("comments.add"), section()));
    await comeBack(31);
    comments = [bens];
    await type(newComment(), "Half a thought");
    await send();
    expect(bodies()).toEqual(["Ben's thought", "Mine"]);
    expect(newComment().value).toBe("Half a thought");
    await go("#/");
    expect(marks()).toContain("2 comments");
  });

  it.each(["sent", "reversed"])("keeps the count when two acknowledgements arrive in %s order", async (order) => {
    comments = [mine];
    await mount();
    holding.add("POST /listings/a/comments").add("DELETE /listings/a/comments/c1");
    await type(newComment(), "Two");
    await click(button(t("comments.add"), section()));
    await click(button(t("comments.delete"), section()));
    await click(button(t("comments.delete"), document.querySelector(".ui-dialog")!));
    if (order === "reversed") held.reverse();
    await release();
    expect(bodies()).toEqual(["Two"]);
    // The closing dialog steps back in history, which under load can undo the first move to the list.
    await vi.waitFor(async () => {
      await go("#/");
      expect(marks()).toContain("1 comment");
    }, APP_WAIT);
    expect(marks()).not.toContain("2 comments");
  });

  it("keeps the thread and offers a retry when the read after a comment fails", async () => {
    await mount();
    await type(newComment(), "Mine");
    const server = globalThis.fetch;
    let broken = true;
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) =>
      broken && path === "/listings/a" ? new Response("{}", { status: 500 }) : server(path, init),
    );
    await click(button(t("comments.add"), section()));
    expect(bodies()).toEqual(["Mine"]);
    await type(newComment(), "Half a thought");
    broken = false;
    comments = [...comments, bens];
    await click(button(t("unreachable.retry"), section()));
    expect(bodies()).toEqual(["Mine", "Ben's thought"]);
    expect(button(t("unreachable.retry"), section())).toBeUndefined();
    expect(newComment().value).toBe("Half a thought");
  });

  /** Every read of the listing fails until the returned call. */
  function breakReads() {
    const server = globalThis.fetch;
    let broken = true;
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) =>
      broken && path === "/listings/a" ? new Response("{}", { status: 500 }) : server(path, init),
    );
    return () => void (broken = false);
  }

  async function post(body: string) {
    await type(newComment(), body);
    await click(button(t("comments.add"), section()));
  }

  it("keeps a newer failed read retryable when an older one succeeds", async () => {
    await mount();
    holding.add("GET /listings/a");
    await post("Mine");
    comments = [...comments, bens];
    const mend = breakReads();
    await post("Again");
    mend();
    await release();
    holding.clear();
    await click(button(t("unreachable.retry"), section()));
    expect(bodies()).toContain("Ben's thought");
    expect(button(t("unreachable.retry"), section())).toBeUndefined();
  });

  it("takes the count of a comment sent after the one on show, though it is lower", async () => {
    comments = [theirs, bens];
    await mount();
    await type(newComment(), "Mine");
    const send = holdBeforeServer("POST /listings/a/comments");
    await click(button(t("comments.add"), section()));
    await go("#/");
    expect(marks()).toContain("2 comments");
    comments = [];
    await go("#/listing/a");
    await go("#/");
    breakReads();
    await send();
    expect(marks()).toContain("1 comment");
    expect(marks()).not.toContain("2 comments");
  });

  it("keeps a rating still on its way while the comments are read again", async () => {
    await mount();
    const send = holdBeforeServer("PUT /listings/a/reaction");
    await rate(t("rating.like"));
    await post("Mine");
    expect(pressed()).toEqual([t("rating.like")]);
    await send();
    expect(pressed()).toEqual([t("rating.like")]);
  });

  it("shows no failure when a list read overtakes the read after a comment", async () => {
    await mount();
    holding.add("GET /listings/a");
    await post("Mine");
    await go("#/");
    comments = [...comments, bens];
    await comeBack(31);
    holding.clear();
    await release();
    await go("#/listing/a");
    expect(bodies()).toEqual(["Mine", "Ben's thought"]);
    expect(button(t("unreachable.retry"), section())).toBeUndefined();
  });

  const status = () => click(button(t("status.offer")));
  /** Lets the answer at `index` of those waiting arrive. */
  const arrive = (index: number) =>
    act(async () => {
      held.splice(index, 1)[0]!();
      await settle();
    });

  it("counts a comment the server took after a reload and after the others were removed", async () => {
    comments = [theirs, bens];
    await mount();
    await type(newComment(), "Mine");
    const send = holdBeforeServer("POST /listings/a/comments");
    await click(button(t("comments.add"), section()));
    await comeBack(31);
    await go("#/");
    expect(marks()).toContain("2 comments");
    comments = [];
    breakReads();
    await send();
    expect(marks()).toContain("1 comment");
    expect(marks()).not.toContain("2 comments");
  });

  it("does not bring an old thread back with a status save that answers late", async () => {
    comments = [theirs];
    await mount();
    holding.add("PATCH /listings/a");
    await status();
    comments = [{ ...theirs, body: "Edited by Ben" }];
    await comeBack(31);
    holding.clear();
    breakReads();
    await post("Mine");
    await release();
    expect(bodies()).toEqual(["Edited by Ben", "Mine"]);
  });

  it("does not replay an acknowledged comment over a newer edit", async () => {
    await mount();
    holding.add("POST /listings/a/comments").add("PATCH /listings/a");
    await post("Mine");
    comments = [{ ...comments[0]!, body: "Changed elsewhere" }];
    await status();
    holding.clear();
    breakReads();
    await arrive(0);
    await arrive(0);
    expect(bodies()).toEqual(["Changed elsewhere"]);
  });

  it("does not replay an acknowledged rating over a newer one", async () => {
    await mount();
    holding.add("PUT /listings/a/reaction").add("PATCH /listings/a");
    await rate(t("rating.like"));
    reactions = [{ personId: "p1", value: "no", updatedAt: at }];
    await status();
    holding.clear();
    await arrive(0);
    await arrive(0);
    expect(pressed()).toEqual([t("rating.no")]);
  });

  it("keeps the count when an older acknowledgement arrives after a newer one", async () => {
    comments = [mine];
    await mount();
    holding.add("POST /listings/a/comments").add("DELETE /listings/a/comments/c1");
    await click(button(t("comments.delete"), section()));
    await click(button(t("comments.delete"), document.querySelector(".ui-dialog")!));
    await post("Two");
    await comeBack(31);
    breakReads();
    holding.clear();
    await arrive(1);
    await arrive(0);
    // The closing dialog steps back in history, which under load can undo the first move to the list.
    await vi.waitFor(async () => {
      await go("#/");
      expect(marks()).toContain("1 comment");
    }, APP_WAIT);
  });

  it("takes a newer answer to a request that left before the reload", async () => {
    await mount();
    const send = holdBeforeServer("PATCH /listings/a");
    await status();
    await comeBack(31);
    comments = [bens];
    await send();
    expect(bodies()).toEqual(["Ben's thought"]);
  });
});
