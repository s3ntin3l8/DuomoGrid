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

const json = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

export async function beforeScene({ context, page, scene }) {
  // The summary is only visible on paper. The print dialog itself does nothing in a headless browser.
  if (scene.name.startsWith("print-summary")) await page.emulateMedia({ media: "print" });
  if (!["gate", "gate-german", "gate-refused"].includes(scene.name)) {
    await context.addInitScript((token) => window.localStorage.setItem("duomo.token", token), DEMO_TOKEN);
  }
  // The device knows its person, except where the desk is meant to ask.
  if (scene.name !== "who-is-this" && scene.name !== "listing-rate-who") {
    await context.addInitScript((id) => window.localStorage.setItem("duomo.person", id), DEMO_PERSON_ID);
  }
  if (scene.name.endsWith("-german")) {
    await context.addInitScript(() => window.localStorage.setItem("duomo.language", "de"));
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
  if (["assistant-configured", "assistant-german", "listing-ask", "listing-ask-german", "compare-ask"].includes(scene.name)) {
    // The demo has no AI provider. Only the desk is told there is one, and the scene sends nothing to it.
    await context.route("**/ai/settings", (route) =>
      route.fulfill(
        json({ provider: "openai", baseUrl: "http://127.0.0.1:11434/v1", model: "demo-model", hasApiKey: false, autoExtractOnSave: false, configured: true }),
      ),
    );
  }
}
