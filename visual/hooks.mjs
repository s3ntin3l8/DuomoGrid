// visual-kit hooks (CONTRACT.md). Every scene opens the desk with the demo token, except the sign-in gate, and the
// browser never leaves the demo.
import { DEMO_PERSON_ID, DEMO_TOKEN } from "../scripts/demo/setup.mjs";

/** A blank basemap. Real tiles would reach the network and change under the pictures. */
const BASEMAP = {
  version: 8,
  sources: {},
  layers: [{ id: "background", type: "background", paint: { "background-color": "#e8e4da" } }],
};

const DARK_BASEMAP = { ...BASEMAP, layers: [{ id: "background", type: "background", paint: { "background-color": "#0c0c0c" } }] };

/** A flat block in place of a photo. Nothing is loaded from a portal. */
const PHOTO = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#cdbfa8"/></svg>';
const PHOTO_URL = "https://pictures.immobilienscout24.de/demo/photo.svg";

/** How long nothing may be on its way before the page counts as finished. */
const QUIET_MS = 300;
const QUIET_TIMEOUT_MS = 15_000;

/** The requests of each page that have no answer yet, and when that last changed. */
const traffic = new WeakMap();

function watchRequests(page) {
  const state = { open: new Set(), changed: Date.now() };
  const note = (change) => (request) => {
    change(request);
    state.changed = Date.now();
  };
  page.on("request", note((request) => state.open.add(request)));
  page.on("requestfinished", note((request) => state.open.delete(request)));
  page.on("requestfailed", note((request) => state.open.delete(request)));
  traffic.set(page, state);
}

/** Playwright's own "networkidle" is about the first load only, not about what a click asks for. */
async function quiet(page) {
  const state = traffic.get(page);
  const until = Date.now() + QUIET_TIMEOUT_MS;
  while (state.open.size > 0 || Date.now() - state.changed < QUIET_MS) {
    if (Date.now() > until) throw new Error(`still waiting for ${[...state.open].map((request) => request.url()).join(", ") || "quiet"}`);
    await page.waitForTimeout(50);
  }
}

/** No placeholder is left, and every map has its pins. */
async function drawn(page) {
  try {
    await page.waitForFunction(() => !document.querySelector(".skeleton") && [...document.querySelectorAll(".map-canvas")].every((map) => map.dataset.synced));
  } catch (error) {
    // The message's first line is all the report shows, so what is still waiting goes into it.
    const left = await page.evaluate(() => {
      const path = (node) => {
        const names = [];
        for (let at = node; at && at !== document.body && names.length < 5; at = at.parentElement) names.unshift([at.localName, ...at.classList].join("."));
        return names.join(" > ");
      };
      const skeletons = [...document.querySelectorAll(".skeleton")].map((node) => `skeleton at ${path(node)}`);
      const maps = [...document.querySelectorAll(".map-canvas:not([data-synced])")].map((node) => `unsynced map at ${path(node)}`);
      return [...new Set([...skeletons, ...maps])].join("; ");
    });
    error.message = `not drawn (${left || "nothing left by now"}) at ${page.url()}: ${error.message}`;
    throw error;
  }
}

/** Waits until the page shows its finished state, at the same scroll position every time. */
export async function settle({ page, scene }) {
  // These scenes show a request that never answers.
  if (scene.name.endsWith("-loading") || scene.name === "assistant-waiting") return;
  /* global requestAnimationFrame -- the functions below run in the page */
  await quiet(page);
  // The map's code is loaded on demand, and the map says when its pins are on it.
  await drawn(page);
  // A picture is asked for when it comes near the window. Pass by all of them now, not while the shot is taken, and
  // end at the top: a full page draws its sticky and fixed parts where the scroll position puts them.
  await page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const waiting = document.querySelector(".image-box");
    for (let top = 0; waiting && top < document.documentElement.scrollHeight; top += window.innerHeight) {
      window.scrollTo(0, top);
      await frame();
    }
    window.scrollTo(0, 0);
    // A click scrolls the list by however much it was out of view at that moment.
    document.querySelectorAll(".sl-list").forEach((list) => (list.scrollTop = 0));
    // The assistant's panel puts the focus on its first control, with or without a ring around it.
    if (document.activeElement?.matches(".ask-panel .ui-close")) document.activeElement.blur();
    await frame();
  });
  await quiet(page);
  await page.evaluate(async () => {
    await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

/**
 * Runs in the page. For a full-page shot Chromium sometimes gives the page a window of 1 by 1 pixel for a few
 * milliseconds. The desk then took its phone layout and dropped the map, and the shot showed the new map before it had
 * its pins. No person's window is that small, so while it lasts a media query keeps the answer it had before.
 * This works because the desk asks again on every change (`useMedia`): a query object made earlier still reports the tiny
 * window, and so do the `@media` rules of the stylesheets.
 */
function keepMediaAnswers() {
  const ask = window.matchMedia.bind(window);
  const answers = new Map();
  window.matchMedia = (query) => {
    const media = ask(query);
    if (window.innerWidth > 1) answers.set(query, media.matches);
    else if (answers.has(query)) Object.defineProperty(media, "matches", { value: answers.get(query) });
    return media;
  };
}

const json = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

/** Four changes to the demo's flat. The rooms were "proposed" for another number than it has, so that row reads as changed since. */
function proposalAnswer(flat) {
  const fields = [
    { field: "livingAreaM2", before: 82, after: 84, source: "listing", note: "Stated under the floor area." },
    { field: "rooms", before: 2, after: 3.5, source: "user", note: "" },
    { field: "valuation.ownershipShare", before: null, after: 0.0225, source: "description", note: "225/10,000 in the declaration of division." },
    { field: "valuation.yieldPercent", before: null, after: 3, source: "user", note: "" },
  ];
  return {
    reply: "I found four values for the estimate. Nothing is saved until you apply them.",
    toolCalls: [{ name: "get_listing", args: {}, summary: "Read the listing" }],
    proposals: [
      {
        id: "demo-proposal",
        listingId: flat.id,
        title: flat.listing.title,
        fields,
        changes: { livingAreaM2: 84, rooms: 3.5, valuation: { ownershipShare: 0.0225, yieldPercent: 3 } },
      },
    ],
  };
}

/** Two answers to the flat's checklist, one of them a problem, and one new entry. */
function checklistAnswer(flat, items) {
  const answer = (key, state, note, said) => {
    const item = items.find((held) => held.key === key);
    return { key, itemId: item.id, text: item.text, before: { state: item.state, note: item.note }, after: { state, note }, source: "user", note: said };
  };
  return {
    reply: "I put your notes into the viewing checklist. Nothing is saved until you apply them.",
    toolCalls: [{ name: "get_checklist", args: {}, summary: "Read the checklist" }],
    proposals: [],
    checklistProposals: [
      {
        id: "demo-checklist",
        listingId: flat.id,
        title: flat.listing.title,
        answers: [
          answer("all.light", "ok", "Sun in the living room until the evening.", "Bright all afternoon."),
          answer("all.damp", "problem", "Stain under the bedroom window.", "A stain under the window."),
        ],
        add: [{ text: "Lift", state: "open", note: "Ask when it was last serviced.", source: "user", sourceNote: "The lift looked old." }],
      },
    ],
  };
}

/** A new viewing for the demo's flat, and its coming one moved to another day. */
function viewingAnswer(flat, events) {
  const fieldsOf = ({ kind, title, startsAt, allDay, durationMinutes, note }) => ({ kind, title, startsAt, allDay, durationMinutes, note });
  const coming = fieldsOf(events.find((event) => event.startsAt === "2026-10-02T12:30:00.000Z"));
  const entry = { listingId: flat.id, title: flat.listing.title, source: "user" };
  return {
    reply: "I proposed a second viewing and a new time for the first one. Nothing is saved until you apply them.",
    toolCalls: [{ name: "list_events", args: {}, summary: "Listed the viewings" }],
    proposals: [],
    eventProposals: [
      {
        ...entry,
        id: "demo-viewing",
        eventId: null,
        before: null,
        after: { kind: "viewing", title: null, startsAt: "2026-10-06T15:00:00.000Z", allDay: false, durationMinutes: 30, note: "Look at the cellar and the roof." },
        note: "Tuesday at five.",
      },
      {
        ...entry,
        id: "demo-moved",
        eventId: events.find((event) => event.startsAt === coming.startsAt).id,
        before: coming,
        after: { ...coming, startsAt: "2026-10-02T14:00:00.000Z" },
        note: "The agent is running late.",
      },
    ],
  };
}

export async function beforeScene({ context, page, scene }) {
  watchRequests(page);
  await context.addInitScript(keepMediaAnswers);
  // visual-kit measures the page after `settle` and before the shot, so ask once more when the shot is about to be taken.
  if (!scene.name.endsWith("-loading")) {
    const screenshot = page.screenshot.bind(page);
    page.screenshot = async (options) => {
      await drawn(page);
      return screenshot(options);
    };
  }
  // The summary is only visible on paper. The print dialog itself does nothing in a headless browser.
  if (scene.name.startsWith("print-summary")) await page.emulateMedia({ media: "print" });
  if (!["gate", "gate-german", "gate-refused"].includes(scene.name)) {
    await context.addInitScript((token) => window.localStorage.setItem("duomo.token", token), DEMO_TOKEN);
  }
  // The device knows its person, except where the desk is meant to ask.
  if (scene.name !== "who-is-this" && scene.name !== "listing-rate-who" && !scene.name.startsWith("intro-")) {
    await context.addInitScript((id) => window.localStorage.setItem("duomo.person", id), DEMO_PERSON_ID);
  }
  // A toast leaves after four seconds, one about a failure after eight, which a slow machine can take to get to the shot.
  // This drops every timer of that length: in `unreachable` also the places-nearby retry (useNearby.ts), if one is pending.
  const toastMs = { "toast-saved": 4000, unreachable: 8000 }[scene.name];
  if (toastMs) {
    await context.addInitScript((leaves) => {
      const later = window.setTimeout.bind(window);
      // Returning 0, a dummy timer id, never schedules the callback. It does not mean "after 0 ms".
      window.setTimeout = (run, ms, ...rest) => (ms === leaves ? 0 : later(run, ms, ...rest));
    }, toastMs);
  }
  if (scene.name.endsWith("-german")) {
    await context.addInitScript(() => window.localStorage.setItem("duomo.language", "de"));
  }
  // The card is shown to a phone that has seen the introduction.
  if (scene.name === "settings-this-phone") await context.addInitScript(() => window.localStorage.setItem("duomo.introduced", "1"));
  if (scene.name === "settings-this-phone" || scene.name.startsWith("intro-")) {
    // The apps' listener, answering `ready` as an app would. The German scene is the iOS app, which says one line more.
    /* global CustomEvent -- the script below runs in the page */
    await context.addInitScript((platform) => {
      const listener = {
        postMessage(message) {
          if (JSON.parse(message).type !== "ready") return;
          const detail = { platform, version: "0.2.1", server: "https://duomogrid.example.org", waiting: 0 };
          window.dispatchEvent(new CustomEvent("duomo:app", { detail }));
        },
      };
      if (platform === "ios") window.webkit = { messageHandlers: { duomoApp: listener } };
      else window.duomoApp = listener;
    }, scene.name.endsWith("-german") ? "ios" : "android");
  }
  if (scene.name === "shortlist-both-like") {
    await context.addInitScript(() => window.localStorage.setItem("duomo.filters", JSON.stringify({ view: "bothLike" })));
  }
  if (scene.name === "shortlist-offline") {
    // Few enough rows that the group at the end is on screen at every width.
    await context.addInitScript(() => window.localStorage.setItem("duomo.filters", JSON.stringify({ types: ["apartment"] })));
  }
  if (scene.name === "shortlist-german-numbers") {
    await context.addInitScript(() => window.localStorage.setItem("duomo.numberStyle", "de"));
  }
  if (scene.name.startsWith("shortlist-changes")) {
    // A last visit before the demo's later saves and price cuts.
    await context.addInitScript(() => window.localStorage.setItem("duomo.lastVisit", JSON.stringify({ at: "2026-09-01T00:00:00.000Z", market: {} })));
  }
  await context.route("https://tiles.openfreemap.org/**", (route) => route.fulfill(json(route.request().url().endsWith("/styles/dark") ? DARK_BASEMAP : BASEMAP)));

  // A real code is random and would differ in every picture.
  if (scene.name === "settings-pair-code") {
    const code = "demo-pairing-code-0123456789-abcdefghijklm"; // pragma: allowlist secret
    await context.route("**/auth/pair-code", (route) => route.fulfill(json({ code, expiresAt: "2026-10-01T09:05:00.000Z" })));
  }
  if (scene.name === "gate-expired") {
    await context.route("**/auth/session", (route) => route.fulfill(json({ mode: "proxy" })));
    await context.route("**/listings", (route) => route.fulfill({ ...json({ error: "Invalid ingest token." }), status: 401 }));
  }
  if (scene.name === "gate-unset") {
    await context.route("**/listings", (route) => route.fulfill({ ...json({ error: "Ingest token is not configured." }), status: 503 }));
  }
  if (scene.name === "compare-loading" || scene.name === "compare-failed") {
    await context.addInitScript(() => window.sessionStorage.setItem("duomo.picks", JSON.stringify(["a", "b"])));
  }
  // A screen that is loading stays marked busy, and visual-kit waits for no such mark before it shoots.
  /* global document, MutationObserver -- the script below runs in the page */
  if (scene.name.endsWith("-loading")) {
    await context.addInitScript(() => {
      new MutationObserver(() => document.querySelectorAll('[aria-busy="true"]').forEach((node) => node.removeAttribute("aria-busy"))).observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["aria-busy"],
      });
    });
  }
  // The read never answers, so the placeholders stay.
  if (["shortlist-loading", "listing-loading", "compare-loading", "assumptions-loading"].includes(scene.name)) {
    await context.route("**/listings", () => {});
  }
  if (["shortlist-failed", "listing-failed", "assumptions-failed", "compare-failed"].includes(scene.name)) {
    await context.route("**/listings", (route) => route.fulfill({ ...json({ error: "Could not read the database." }), status: 500 }));
  }
  if (scene.name === "upcoming-loading") await context.route(/\/events(\?|$)/, () => {});
  // One part of the desk cannot be read; the rest answers.
  const broken = { "upcoming-failed": /\/events(\?|$)/, "assistant-failed": /\/ai\/settings$/, "settings-failed": /\/people$/ }[scene.name];
  if (broken) await context.route(broken, (route) => route.fulfill({ ...json({ error: "Could not read the database." }), status: 500 }));
  if (scene.name === "unreachable") {
    await context.route(/\/listings\/[^/?]+$/, (route) => (route.request().method() === "PATCH" ? route.abort() : route.continue()));
  }
  if (scene.name === "shortlist-empty") {
    await context.route("**/listings", (route) => route.fulfill(json([])));
  }
  if (scene.name === "listing-cover" || scene.name.startsWith("viewer-")) {
    await context.route("https://pictures.immobilienscout24.de/**", (route) => route.fulfill({ status: 200, contentType: "image/svg+xml", body: PHOTO }));
    const images = [1, 2, 3].map((number) => ({ url: `${PHOTO_URL}?${number}`, caption: null, kind: number === 3 ? "floorplan" : "photo", copyPath: null }));
    const withPhotos = (row) => ({ ...row, coverUrl: `${PHOTO_URL}?1`, coverCopyPath: null, listing: { ...row.listing, images: row.listing.images.length || !row.descriptionFindings ? row.listing.images : images } });
    await context.route(/\/listings(\/[^/?]+)?$/, async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const body = await (await route.fetch()).json();
      return route.fulfill(json(Array.isArray(body) ? body.map(withPhotos) : withPhotos(body)));
    });
  }
  // The demo's pair is linked. These scenes show it as it was before the press, without writing to the demo.
  if (scene.name.startsWith("listing-duplicate-")) {
    await context.route(/\/listings\/[^/?]+$/, async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const body = await (await route.fetch()).json();
      const candidates = (body.duplicates ?? []).map((id) => ({ id, reasons: ["same town", "same area", "price 1 percent apart", "same number of rooms"] }));
      return route.fulfill(json({ ...body, duplicates: [], duplicateCandidates: candidates }));
    });
    // The list still carries the link, which only hides the other row there.
    await context.route("**/listings", async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const body = await (await route.fetch()).json();
      return route.fulfill(json(body.map((row) => ({ ...row, duplicateOf: null, duplicates: [] }))));
    });
  }
  if (["assistant-configured", "assistant-german", "listing-ask", "listing-ask-german", "compare-ask", "shortlist-ask", "assistant-conversation", "assistant-long-question", "assistant-waiting", "listing-ask-proposal", "listing-ask-viewing", "listing-ask-checklist", "assistant-proposal", "assistant-reopened", "listing-tab-value"].includes(scene.name)) {
    // The demo has no AI provider. Only the desk is told there is one, and no request leaves the browser for it.
    await context.route("**/ai/settings", (route) =>
      route.fulfill(
        json({ provider: "openai", baseUrl: "http://127.0.0.1:11434/v1", model: "demo-model", hasApiKey: false, autoExtractOnSave: false, configured: true }),
      ),
    );
  }
  if (scene.name === "listing-ask-proposal" || scene.name === "assistant-proposal") {
    await context.route("**/ai/chat", async (route) => {
      const listed = await page.request.get(new URL("/listings", route.request().url()).href, { headers: { authorization: `Bearer ${DEMO_TOKEN}` } });
      const flat = (await listed.json()).find((row) => row.listing.title === "Bright three-room flat with balcony");
      return route.fulfill(json(proposalAnswer(flat)));
    });
  }
  if (scene.name === "listing-ask-viewing") {
    await context.route("**/ai/chat", async (route) => {
      const read = async (path) => {
        const answer = await page.request.get(new URL(path, route.request().url()).href, { headers: { authorization: `Bearer ${DEMO_TOKEN}` } });
        return answer.json();
      };
      const flat = (await read("/listings")).find((row) => row.listing.title === "Bright three-room flat with balcony");
      return route.fulfill(json(viewingAnswer(flat, (await read(`/listings/${flat.id}`)).events)));
    });
  }
  if (scene.name === "listing-ask-checklist") {
    await context.route("**/ai/chat", async (route) => {
      const read = async (path) => {
        const answer = await page.request.get(new URL(path, route.request().url()).href, { headers: { authorization: `Bearer ${DEMO_TOKEN}` } });
        return answer.json();
      };
      const flat = (await read("/listings")).find((row) => row.listing.title === "Bright three-room flat with balcony");
      return route.fulfill(json(checklistAnswer(flat, (await read(`/listings/${flat.id}/checklist`)).items)));
    });
  }
  // The demo's person has conversations; this one shows the list before the first question.
  if (scene.name === "assistant-history-empty") await context.route("**/ai/conversations", (route) => route.fulfill(json({ conversations: [] })));
  // The answer never comes, so the waiting line and the Stop button stay.
  if (scene.name === "assistant-waiting") await context.route("**/ai/chat", () => {});
  if (scene.name === "assistant-conversation") {
    await context.route("**/ai/chat", (route) =>
      route.fulfill(
        json({
          reply: "**One of them.** Here is how they compare with your limit of 1,650 €:\n\n- The flat costs **1,623 €** a month all in, 27 € under it.\n- The house is over it.",
          model: "demo-model",
          toolCalls: [{ name: "list_listings", args: {}, summary: "Listed 5 matching listing(s)" }],
        }),
      ),
    );
  }
}
