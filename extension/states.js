/** What the popup draws for a single listing: the card, what was found, and the notices under it. */

export function money(value) {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(value);
}

const number = (value) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(value);
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const sentence = (parts) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]);

/** A plot and a rental are never given a score, and a plot has no living area or energy figure. */
const isLand = (listing) => listing.propertyType === "land";
const isRent = (listing) => (listing.listingKind ?? listing.offer) === "rent";

function facts(listing) {
  const area = isLand(listing) ? listing.plotAreaM2 : listing.livingAreaM2;
  const price = listing.priceEur != null ? money(listing.priceEur) : listing.priceOnRequest ? "price on request" : "price not stated";
  return [
    isRent(listing) ? "Rent" : isLand(listing) ? "Plot" : "Buy",
    isRent(listing) && listing.priceEur != null ? `${price} cold` : price,
    area ? `${number(area)} m²` : null,
    listing.rooms ? `${number(listing.rooms)} ${listing.rooms === 1 ? "room" : "rooms"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function found(listing) {
  const images = listing.images ?? [];
  const plans = images.filter((image) => image.kind === "floorplan").length;
  const photos = images.length - plans;
  const certificate = listing.energyClass || listing.energyKwh != null || listing.energyCert;
  const parts = [
    photos ? plural(photos, "photo") : null,
    plans ? plural(plans, "floor plan") : null,
    certificate && !isLand(listing) ? "the energy certificate" : null,
  ].filter(Boolean);
  const gaps = [];
  if (listing.priceEur == null) gaps.push("price");
  if ((isLand(listing) ? listing.plotAreaM2 : listing.livingAreaM2) == null) gaps.push("area");
  // A certificate can name its type and still carry no figure.
  if (!isLand(listing) && !listing.energyClass && listing.energyKwh == null) {
    gaps.push(listing.energyCert ? "energy class or consumption" : "energy");
  }
  return [parts.length ? `Found ${sentence(parts)}.` : "", gaps.length ? `Not detected: ${gaps.join(", ")}.` : ""]
    .filter(Boolean)
    .join(" ");
}

export function showCard(listing) {
  document.querySelector("#card").hidden = false;
  document.querySelector("#title").textContent = listing.title || "Listing";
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
    element("p", "Nothing to save on this page.", "headline"),
    element("p", reason || "Open a single listing on ImmoScout24, Immowelt or baupilot.com. Search results and maps cannot be saved.", "sub"),
  ]);
}

/** The confirmation of a save. A figure the server did not send is left out. */
export function showSaved(created, listing, analysis, limitDeltaEur) {
  const figures = [];
  if (analysis) {
    if (isRent(listing) || isLand(listing)) figures.push("Not scored");
    else if (analysis.score != null) figures.push(`Score ${analysis.score}`);
    if (analysis.monthlyTotal != null) figures.push(`${money(analysis.monthlyTotal)} a month`);
  }
  if (limitDeltaEur != null) {
    figures.push(`${money(Math.abs(limitDeltaEur))} ${limitDeltaEur < 0 ? "over" : "under"} your limit`);
  }
  hideFound();
  showStatus([element("strong", created ? "✓ Saved." : "✓ Updated."), ` ${figures.join(" · ")}`], "good");
}

function day(iso) {
  const date = new Date(iso ?? "");
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" };
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", ...year }).format(date);
}

export function showPriceChanged(stored, price) {
  hideFound();
  const since = day(stored.priceHistory?.points?.find((point) => point.source === "saved")?.at);
  showStatus(
    [
      since ? `In your shortlist since ${since}. ` : "Already in your shortlist. ",
      "The price is now ",
      element("strong", money(price)),
      `, it was ${money(stored.listing.priceEur)}.`,
    ],
    "quiet",
  );
}
