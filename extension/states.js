/** What the popup draws for a single listing: the card, what was found, and the notices under it. */
import { getMessage, uiLanguage } from "./i18n.js";

export function money(value) {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(uiLanguage(), { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(value);
}

export const number = (value) => new Intl.NumberFormat(uiLanguage(), { maximumFractionDigits: 2 }).format(value);
const sentence = (parts) => (parts.length > 1 ? getMessage("listEnd", parts.slice(0, -1).join(", "), parts.at(-1)) : parts[0]);

/** A plot and a rental are never given a score, and a plot has no living area or energy figure. */
const isLand = (listing) => listing.propertyType === "land";
const isRent = (listing) => (listing.listingKind ?? listing.offer) === "rent";

function facts(listing) {
  const area = isLand(listing) ? listing.plotAreaM2 : listing.livingAreaM2;
  const price = listing.priceEur != null ? money(listing.priceEur) : listing.priceOnRequest ? getMessage("priceOnRequest") : getMessage("priceNotStated");
  return [
    isRent(listing) ? getMessage("kindRent") : isLand(listing) ? getMessage("kindPlot") : getMessage("kindBuy"),
    isRent(listing) && listing.priceEur != null ? getMessage("coldRent", price) : price,
    area ? getMessage("areaValue", number(area)) : null,
    listing.rooms ? rooms(listing.rooms) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

const rooms = (count) => (count === 1 ? getMessage("roomOne", number(count)) : getMessage("roomMany", number(count)));
const photoCount = (count) => (count === 1 ? getMessage("photoOne", count) : getMessage("photoMany", count));
const planCount = (count) => (count === 1 ? getMessage("floorPlanOne", count) : getMessage("floorPlanMany", count));

function found(listing) {
  const images = listing.images ?? [];
  const plans = images.filter((image) => image.kind === "floorplan").length;
  const photos = images.length - plans;
  const certificate = listing.energyClass || listing.energyKwh != null || listing.energyCert;
  const parts = [
    photos ? photoCount(photos) : null,
    plans ? planCount(plans) : null,
    certificate && !isLand(listing) ? getMessage("energyCertificate") : null,
  ].filter(Boolean);
  const gaps = [];
  if (listing.priceEur == null) gaps.push(getMessage("gapPrice"));
  if ((isLand(listing) ? listing.plotAreaM2 : listing.livingAreaM2) == null) gaps.push(getMessage("gapArea"));
  // A certificate can name its type and still carry no figure.
  if (!isLand(listing) && !listing.energyClass && listing.energyKwh == null) {
    gaps.push(listing.energyCert ? getMessage("gapEnergyFigure") : getMessage("gapEnergy"));
  }
  return [parts.length ? getMessage("foundParts", sentence(parts)) : "", gaps.length ? getMessage("notDetected", gaps.join(", ")) : ""]
    .filter(Boolean)
    .join(" ");
}

export function showCard(listing) {
  document.querySelector("#card").hidden = false;
  document.querySelector("#title").textContent = listing.title || getMessage("untitledListing");
  document.querySelector("#meta").textContent = facts(listing);
  const thumb = document.querySelector("#thumb");
  const photo = (listing.images ?? []).find((image) => image.kind !== "floorplan" && /^https:\/\//.test(image.url ?? ""));
  thumb.hidden = !photo;
  if (photo) {
    thumb.onerror = () => {
      thumb.hidden = true;
    };
    thumb.src = photo.url;
  }
  const line = document.querySelector("#found");
  line.textContent = found(listing);
  line.hidden = !line.textContent;
}

/** `parts` are strings and elements. `tone` is `good`, `quiet`, `bad` or nothing. */
export function showStatus(parts, tone = "") {
  const node = document.querySelector("#status");
  node.className = tone;
  node.replaceChildren(...[parts].flat().filter(Boolean));
}

export function element(tag, text, className = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

/** What was found belongs to the ready state alone; `showCard` brings it back. */
export function hideFound() {
  document.querySelector("#found").hidden = true;
}

export function showNothing(reason) {
  showStatus([
    element("p", getMessage("nothingToSave"), "headline"),
    element("p", reason || getMessage("openSingleListing"), "sub"),
  ]);
}

/** The open page says its listing is gone. `note` is what is known about the shortlist, or what happened to the report. */
export function showGone(note, tone = "") {
  showStatus(
    [element("p", getMessage("goneTitle"), "headline"), element("p", getMessage("goneText"), "sub"), note && element("p", note, "sub")],
    tone,
  );
}

/** The confirmation of a save. A figure the server did not send is left out. */
export function showSaved(created, listing, analysis, limitDeltaEur) {
  const figures = [];
  if (analysis) {
    if (isRent(listing) || isLand(listing)) figures.push(getMessage("notScored"));
    else if (analysis.score != null) figures.push(getMessage("score", analysis.score));
    if (analysis.monthlyTotal != null) figures.push(getMessage("perMonth", money(analysis.monthlyTotal)));
  }
  if (limitDeltaEur != null) {
    const amount = money(Math.abs(limitDeltaEur));
    figures.push(limitDeltaEur < 0 ? getMessage("overLimit", amount) : getMessage("underLimit", amount));
  }
  hideFound();
  showStatus([element("strong", created ? getMessage("saved") : getMessage("updated")), ` ${figures.join(" · ")}`], "good");
}

function day(iso) {
  const date = new Date(iso ?? "");
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" };
  return new Intl.DateTimeFormat(uiLanguage(), { day: "numeric", month: "long", ...year }).format(date);
}

export function showPriceChanged(stored, price) {
  hideFound();
  const since = day(stored.priceHistory?.points?.find((point) => point.source === "saved")?.at);
  showStatus(
    [
      `${since ? getMessage("inShortlistSince", since) : getMessage("inShortlist")} ${getMessage("priceIsNow")} `,
      element("strong", money(price)),
      `, ${getMessage("priceWas", money(stored.listing.priceEur))}`,
    ],
    "quiet",
  );
}
