import { isAreaPage, readArea, showArea } from "./area.js";
import { pairFromPage } from "./pair.js";
import { findSaved, limitDelta, postListing } from "./server.js";
import { element, hideFound, money, showCard, showNothing, showPriceChanged, showSaved, showStatus } from "./states.js";
import { isNewer, updateLink } from "./update.js";

let current = null;
let area = null;
let savedId = "";
/** Raised by every press and change of server, so a slow answer never draws over a newer state. */
let generation = 0;
let saving = false;
const RELEASES = "https://api.github.com/repos/s3ntin3l8/DuomoGrid/releases/latest";
const UPDATE_TTL_MS = 60 * 60 * 1000;

const $ = (selector) => document.querySelector(selector);

/** The primary button and the two quiet ones below it. An empty `send` hides the button. */
function showButtons({ send = "", open = false, check = false, openQuiet = false }) {
  const button = $("#send");
  button.hidden = !send;
  button.disabled = !send;
  if (send) button.textContent = send;
  $("#open").hidden = !open || !savedId;
  $("#open").className = openQuiet ? "quiet" : "";
  $("#check").hidden = !check;
}

function showReady() {
  savedId = "";
  showCard(current);
  showStatus("");
  showButtons({ send: "Save to your shortlist" });
}

/** A listing saved before at another price gets its own state. Anything else stays ready. */
async function lookUp(connection) {
  const asked = generation;
  if (!current || !/^https?:\/\//.test(connection.apiUrl) || !connection.ingestToken) return;
  const stored = await findSaved(connection, current);
  const before = stored?.listing.priceEur;
  if (asked !== generation || before == null || current.priceEur == null || before === current.priceEur) return;
  savedId = deskId(stored.id);
  showPriceChanged(stored, current.priceEur);
  showButtons({ send: "Update it", open: true, openQuiet: true });
}

function deskId(id) {
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : "";
}

async function readTab(tabId) {
  try {
    const response = await chrome.tabs.sendMessage(tabId, { type: "DUOMO_EXTRACT" });
    if (response) return response;
  } catch {
    /* content script not injected yet */
  }
  await chrome.scripting.executeScript({ target: { tabId }, files: ["extract.js"] });
  const [injected] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => globalThis.duomoExtract(document, location.href),
  });
  return injected?.result;
}

function showHost(apiUrl) {
  let host = "";
  try {
    host = new URL(apiUrl).host;
  } catch {
    /* not paired, or not an address yet */
  }
  $("#host").textContent = host;
}

async function init() {
  const stored = await chrome.storage.sync.get(["apiUrl", "ingestToken", "autoUpdate"]);
  $("#auto").checked = Boolean(stored.autoUpdate);
  $("#url").value = stored.apiUrl || "http://127.0.0.1:3000";
  $("#token").value = stored.ingestToken || "";
  const paired = Boolean(stored.apiUrl && stored.ingestToken);
  showHost(paired ? stored.apiUrl : "");
  $("#manual").open = !paired;
  void noticeUpdate();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    showNothing("");
    return;
  }
  // A development area is read only here, after the popup was opened.
  if (isAreaPage(tab.url)) {
    try {
      const found = await readArea(tab.id);
      if (!found?.ok) {
        showNothing(found?.reason || "This page cannot be read.");
        return;
      }
      showStatus("");
      showButtons({ send: "Save plots" });
      area = showArea(found, money);
    } catch {
      showNothing("This page cannot be read. Reload it, then open the popup again.");
    }
    return;
  }
  // Every baupilot.com page counts, so a town or search page shows why it cannot be saved.
  const expose = /immobilienscout24\.de\/expose\/|immowelt\.de\/expose\/|^https:\/\/(www\.)?baupilot\.com\//.test(tab.url ?? "");
  try {
    const response = await readTab(tab.id);
    if (!response?.ok) {
      showNothing(expose ? response?.reason || "This is not a single listing." : "");
      return;
    }
    current = response.listing;
  } catch {
    showNothing(expose ? "This page cannot be read. Open one listing on ImmoScout24, Immowelt or baupilot.com." : "");
    return;
  }
  showReady();
  $("#copy").disabled = false;
  await lookUp({ apiUrl: stored.apiUrl || "", ingestToken: stored.ingestToken || "" });
}

async function remember() {
  const apiUrl = document.querySelector("#url").value.trim().replace(/\/$/, "");
  const ingestToken = document.querySelector("#token").value.trim();
  await chrome.storage.sync.set({ apiUrl, ingestToken });
  showHost(apiUrl && ingestToken ? apiUrl : "");
  return { apiUrl, ingestToken };
}

/** Another server, or another token, knows other listings. */
async function changeConnection(connection) {
  if (!current || saving) return;
  generation += 1;
  showReady();
  await lookUp(connection);
}

document.querySelector("#pair").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:\/\//.test(tab.url ?? "")) {
    showStatus("Open the desk, then pair.");
    return;
  }
  try {
    const [injected] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: "MAIN",
      func: pairFromPage,
    });
    const paired = injected?.result;
    if (!paired?.ok) {
      showStatus("Open the desk and sign in, then pair. The server did not hand over a token.");
      return;
    }
    const apiUrl = new URL(tab.url).origin;
    await chrome.storage.sync.set({ apiUrl, ingestToken: paired.ingestToken });
    document.querySelector("#url").value = apiUrl;
    document.querySelector("#token").value = paired.ingestToken;
    showHost(apiUrl);
    $("#manual").open = false;
    void changeConnection({ apiUrl, ingestToken: paired.ingestToken });
    showStatus("Paired.");
  } catch {
    showStatus("Open the desk, then pair.");
  }
});

document.querySelector("#auto").addEventListener("change", (event) => {
  void chrome.storage.sync.set({ autoUpdate: event.target.checked });
});
document.querySelector("#url").addEventListener("change", () => {
  void remember().then(changeConnection);
});
document.querySelector("#token").addEventListener("change", () => {
  void remember().then(changeConnection);
});

function showFailure(result) {
  const headline = result.unreachable ? "Could not reach your server." : result.message;
  hideFound();
  showStatus([element("strong", headline), " Nothing was saved."], "bad");
  // A 422 is about the listing itself, so the address and token are not the thing to check.
  showButtons({ send: "Try again", check: result.status !== 422, open: true, openQuiet: true });
}

async function saveListing(connection) {
  // A lookup still on its way must not draw over the save.
  generation += 1;
  saving = true;
  $("#send").disabled = true;
  $("#check").hidden = true;
  showStatus("Saving…");
  const result = await postListing(connection, current);
  saving = false;
  if (!result.ok) {
    showFailure(result);
    $("#send").focus();
    return;
  }
  const asked = generation;
  const { analysis, id } = result.saved;
  savedId = deskId(id);
  showSaved(result.created, current, analysis, null);
  showButtons({ open: true });
  $("#open").focus();
  // The answer to a save does not carry the budget, so it is read afterwards.
  const delta = await limitDelta(connection, analysis?.monthlyTotal);
  if (delta != null && asked === generation) showSaved(result.created, current, analysis, delta);
}

$("#send").addEventListener("click", async () => {
  if (saving || (!current && !area)) return;
  const connection = await remember();
  const problem = !/^https?:\/\//.test(connection.apiUrl)
    ? "Enter the server URL, including http:// or https://."
    : !connection.ingestToken
      ? "Enter the ingest token from the server."
      : "";
  if (problem) {
    showStatus(problem, "bad");
    $("#manual").open = true;
    return;
  }
  if (area) {
    await area.save((listing) => postListing(connection, listing), showStatus);
    return;
  }
  await saveListing(connection);
});

$("#open").addEventListener("click", async () => {
  const { apiUrl } = await remember();
  if (savedId && /^https?:\/\//.test(apiUrl)) await chrome.tabs.create({ url: `${apiUrl}/#/listing/${savedId}` });
});

$("#check").addEventListener("click", () => {
  $("#manual").open = true;
  $("#url").focus();
});

document.querySelector("#copy").addEventListener("click", async () => {
  if (!current) return;
  await navigator.clipboard.writeText(JSON.stringify(current, null, 2));
  showStatus("JSON copied.");
});

async function noticeUpdate() {
  const currentVersion = chrome.runtime.getManifest().version;
  const cached = await chrome.storage.local.get("updateCheck");
  let release = cached.updateCheck;
  if (!release || Date.now() - release.checkedAt > UPDATE_TTL_MS) {
    try {
      const response = await fetch(RELEASES, { headers: { accept: "application/vnd.github+json" } });
      if (!response.ok) return;
      const body = await response.json();
      release = {
        checkedAt: Date.now(),
        tag: body.tag_name,
        html_url: body.html_url,
        assets: body.assets,
      };
      await chrome.storage.local.set({ updateCheck: release });
    } catch {
      return;
    }
  }
  const latest = String(release.tag ?? "").replace(/^v/, "");
  if (!isNewer(latest, currentVersion)) return;
  const link = document.querySelector("#update");
  link.href = updateLink(release, latest);
  link.textContent = `Version ${latest} is out. Replace the files in this folder, then click Reload.`;
  link.hidden = false;
}

void init();
