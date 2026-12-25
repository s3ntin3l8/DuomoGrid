/** The popup for a baupilot.com development area: its available plots, saved one after another on a press. */

import { getMessage } from "./i18n.js";
import { number } from "./states.js";

/** `/<town>/<area>`, two path segments. Only the popup asks; no content script reads such a page. */
export function isAreaPage(href) {
  return /^https:\/\/(www\.)?baupilot\.com\/[^/?#]+\/[^/?#]+\/?([?#]|$)/.test(href ?? "");
}

export async function readArea(tabId) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["extract.js"] });
  const [injected] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => globalThis.duomoExtractArea(document, location.href),
  });
  return injected?.result;
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

export function showArea(area, money) {
  const button = document.querySelector("#send");
  let busy = false;
  const count = () => {
    const ticked = rows.filter((row) => row.box.checked).length;
    button.textContent = ticked === 1 ? getMessage("savePlotOne", ticked) : getMessage("savePlotMany", ticked);
    button.disabled = busy || ticked === 0;
  };

  const rows = area.listings.map((listing) => {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = true;
    box.addEventListener("change", count);
    const size = listing.plotAreaM2 ? getMessage("areaValue", number(listing.plotAreaM2)) : "—";
    // The title is "<plot> - <area>", and the area already heads the list.
    const suffix = ` - ${area.title}`;
    const name = listing.title.endsWith(suffix) ? listing.title.slice(0, -suffix.length) : listing.title;
    const note = node("small", "");
    const text = node("span", name);
    text.append(node("small", `${listing.externalId} · ${size} · ${money(listing.priceEur)}`), note);
    const label = document.createElement("label");
    label.append(box, text);
    const item = document.createElement("li");
    item.append(label);
    document.querySelector("#plots-list").append(item);
    return { listing, box, note };
  });

  document.querySelector("#plots").hidden = false;
  document.querySelector("#plots-title").textContent = area.title || getMessage("developmentArea");
  const skipped = document.querySelector("#plots-skipped");
  skipped.textContent = area.skipped ? getMessage("plotsUnavailable", area.skipped) : "";
  document.querySelector("#copy").hidden = true;
  count();

  /** `post` is the single save's own function. A saved plot is unticked, so a second press sends only the rest. */
  async function save(post, showStatus) {
    if (busy) return;
    const chosen = rows.filter((row) => row.box.checked);
    busy = true;
    for (const row of rows) row.box.disabled = true;
    count();
    let saved = 0;
    let updated = 0;
    let failed = 0;
    let stopped = "";
    for (const [index, row] of chosen.entries()) {
      showStatus(getMessage("savingProgress", index + 1, chosen.length));
      const result = await post(row.listing);
      row.note.className = result.ok ? "" : "error";
      row.note.textContent = result.ok ? (result.created ? getMessage("plotSaved") : getMessage("plotUpdated")) : result.message;
      if (result.ok) {
        row.box.checked = false;
        row.saved = true;
        if (result.created) saved += 1;
        else updated += 1;
        continue;
      }
      failed += 1;
      if (result.stop) {
        stopped = result.message;
        break;
      }
    }
    busy = false;
    for (const row of rows) row.box.disabled = Boolean(row.saved);
    count();
    const summary = failed ? getMessage("areaSummaryFailed", saved, updated, failed) : getMessage("areaSummary", saved, updated);
    showStatus(stopped ? getMessage("areaStopped", stopped, summary) : summary);
  }

  return { save };
}
