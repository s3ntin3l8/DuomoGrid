import { isAreaPage, readArea, showArea } from "./area.js";
import { getMessage } from "./i18n.js";
import { pairFromPage } from "./pair.js";
import { findSaved, limitDelta, postListing, postOffline } from "./server.js";
import { element, hideFound, money, showCard, showGone, showNothing, showPriceChanged, showSaved, showStatus } from "./states.js";
import { isNewer, updateLink } from "./update.js";

let current = null;
let area = null;
/** The identity of a page whose listing the portal says is gone. */
let gone = null;
let savedId = "";
/** Raised by every press and change of server, so a slow answer never draws over a newer state. */
let generation = 0;
let saving = false;
const RELEASES = "https://api.github.com/repos/s3ntin3l8/DuomoGrid/releases/latest";
const UPDATE_TTL_MS = 60 * 60 * 1000;

const $ = (selector) => document.querySelector(selector);

document.documentElement.lang = getMessage("htmlLang");
for (const node of document.querySelectorAll("[data-i18n]")) {
  node.textContent = chrome.i18n.getMessage(node.dataset.i18n);
}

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
  showButtons({ send: getMessage("saveToShortlist") });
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
  showButtons({ send: getMessage("updateIt"), open: true, openQuiet: true });
}

/** Nothing is sent from here without the press: this only reads whether the listing is saved. */
async function showGonePage(connection) {
  const asked = generation;
  savedId = "";
  showGone("");
  showButtons({ send: getMessage("goneMark") });
  if (!/^https?:\/\//.test(connection.apiUrl) || !connection.ingestToken) return;
  const stored = await findSaved(connection, gone);
  if (asked !== generation) return;
  if (stored === null) {
    showGone(getMessage("goneNotSaved"));
    showButtons({});
  } else if (stored) {
    savedId = deskId(stored.id);
    showButtons({ send: getMessage("goneMark"), open: true, openQuiet: true });
  }
}

/** A report that fails is not kept: pressing again, or opening the page again, sends it again. */
async function reportGone(connection) {
  generation += 1;
  saving = true;
  $("#send").disabled = true;
  $("#check").hidden = true;
  showStatus(getMessage("goneSending"));
  // The server answers a saved and an unknown listing alike, so this asks which one it is.
  const stored = await findSaved(connection, gone);
  const result = await postOffline(connection, gone);
  saving = false;
  savedId = deskId(stored?.id);
  if (!result.ok) {
    const headline = result.unreachable ? getMessage("unreachableYours") : getMessage("goneRejected", result.status);
    showStatus([element("strong", headline), ` ${getMessage("goneNotReported")}`], "bad");
    showButtons({ send: getMessage("tryAgain"), check: true, open: true, openQuiet: true });
    $("#send").focus();
    return;
  }
  if (stored === null) showGone(getMessage("goneNotSaved"));
  else showGone(stored ? getMessage("goneMarked") : getMessage("goneReported"), "good");
  showButtons({ open: true });
  if (savedId) $("#open").focus();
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
        showNothing(found?.reason || getMessage("pageUnreadable"));
        return;
      }
      showStatus("");
      showButtons({ send: getMessage("savePlots") });
      area = showArea(found, money);
    } catch {
      showNothing(getMessage("areaUnreadable"));
    }
    return;
  }
  // Every baupilot.com page counts, so a town or search page shows why it cannot be saved.
  const expose = /immobilienscout24\.de\/expose\/|immowelt\.de\/expose\/|^https:\/\/(www\.)?baupilot\.com\//.test(tab.url ?? "");
  try {
    const response = await readTab(tab.id);
    if (response?.offline) {
      gone = response;
      await showGonePage({ apiUrl: stored.apiUrl || "", ingestToken: stored.ingestToken || "" });
      return;
    }
    if (!response?.ok) {
      showNothing(expose ? response?.reason || getMessage("notSingleListing") : "");
      return;
    }
    current = response.listing;
  } catch {
    showNothing(expose ? getMessage("exposeUnreadable") : "");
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
  if ((!current && !gone) || saving) return;
  generation += 1;
  if (gone) {
    await showGonePage(connection);
    return;
  }
  showReady();
  await lookUp(connection);
}

document.querySelector("#pair").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:\/\//.test(tab.url ?? "")) {
    showStatus(getMessage("openDeskFirst"));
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
      showStatus(getMessage("signInFirst"));
      return;
    }
    const apiUrl = new URL(tab.url).origin;
    await chrome.storage.sync.set({ apiUrl, ingestToken: paired.ingestToken });
    document.querySelector("#url").value = apiUrl;
    document.querySelector("#token").value = paired.ingestToken;
    showHost(apiUrl);
    $("#manual").open = false;
    void changeConnection({ apiUrl, ingestToken: paired.ingestToken });
    showStatus(getMessage("paired"));
  } catch {
    showStatus(getMessage("openDeskFirst"));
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
  const headline = result.unreachable ? getMessage("unreachableYours") : result.message;
  hideFound();
  showStatus([element("strong", headline), ` ${getMessage("nothingWasSaved")}`], "bad");
  // A 422 is about the listing itself, so the address and token are not the thing to check.
  showButtons({ send: getMessage("tryAgain"), check: result.status !== 422, open: true, openQuiet: true });
}

async function saveListing(connection) {
  // A lookup still on its way must not draw over the save.
  generation += 1;
  saving = true;
  $("#send").disabled = true;
  $("#check").hidden = true;
  showStatus(getMessage("saving"));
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
  const delta = await limitDelta(connection, analysis?.monthlyOwnShareEur ?? analysis?.monthlyTotal);
  if (delta != null && asked === generation) showSaved(result.created, current, analysis, delta);
}

$("#send").addEventListener("click", async () => {
  if (saving || (!current && !area && !gone)) return;
  const connection = await remember();
  const problem = !/^https?:\/\//.test(connection.apiUrl)
    ? getMessage("needUrl")
    : !connection.ingestToken
      ? getMessage("needToken")
      : "";
  if (problem) {
    showStatus(problem, "bad");
    $("#manual").open = true;
    return;
  }
  if (gone) {
    await reportGone(connection);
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
  showStatus(getMessage("jsonCopied"));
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
  link.textContent = getMessage("updateAvailable", latest);
  link.hidden = false;
}

void init();
