/* DuomoGrid — reads the exposé the user already opened. No requests, no crawl. */
(function () {
  function normKey(key) {
    return String(key)
      .toLowerCase()
      .replaceAll("ä", "ae")
      .replaceAll("ö", "oe")
      .replaceAll("ü", "ue")
      .replaceAll("ß", "ss")
      .replace(/[^a-z0-9]/g, "");
  }

  function parseCoordinate(raw) {
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
    if (raw == null) return null;
    let s = String(raw).trim().replace(/\s/g, "").replace(/°/g, "");
    if (!s) return null;
    if (s.includes(",") && !s.includes(".")) s = s.replace(",", ".");
    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  /** Append a house number unless the last token already is that number, or that number plus one letter (12a). */
  function joinStreet(streetName, houseNumber) {
    const name = String(streetName ?? "").replace(/\s+/g, " ").trim();
    const number = String(houseNumber ?? "").trim();
    if (!name) return null;
    if (!number) return name.slice(0, 160);
    const last = (name.split(" ").at(-1) ?? "").toLowerCase();
    const wanted = number.toLowerCase();
    const already = last === wanted || (last.startsWith(wanted) && /^[a-z]$/.test(last.slice(wanted.length)));
    return (already ? name : `${name} ${number}`).slice(0, 160);
  }

  function parseDeNumber(raw) {
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
    if (raw == null) return null;
    let s = String(raw).trim();
    if (!s || /anfrage/i.test(s)) return null;
    s = s.replace(/\s/g, "").replace(/€/g, "");
    s = s.replace(/m²|qm|kwh.*$/i, "");
    s = s.replace(/[^0-9,.-]/g, "");
    if (!s || s === "-" || s === "." || s === ",") return null;
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  /** Portal placeholders for "not stated". They must read as missing, never as a street or a condition. */
  const ABSENT = /^(no[_ ]information|keine angabe|n\/a)$/i;

  function unwrap(value) {
    if (value == null) return null;
    if (typeof value === "string") return ABSENT.test(value.trim()) ? null : value;
    if (typeof value === "number" || typeof value === "boolean") return value;
    if (Array.isArray(value)) {
      const parts = value.map(unwrap).filter((part) => part != null && part !== "");
      return parts.length ? parts.join(", ") : null;
    }
    if (typeof value === "object") {
      if ("value" in value) return unwrap(value.value);
      if ("amount" in value) return unwrap(value.amount);
      if ("@value" in value) return unwrap(value["@value"]);
    }
    return null;
  }

  function pick(records, aliases) {
    const wanted = new Set(aliases.map(normKey));
    for (const record of records) {
      if (!record || typeof record !== "object") continue;
      for (const [key, value] of Object.entries(record)) {
        if (!wanted.has(normKey(key))) continue;
        const next = unwrap(value);
        if (next != null && next !== "") return next;
      }
    }
    return null;
  }

  function yes(value) {
    const s = String(value ?? "").toLowerCase();
    return value === true || s === "yes" || s === "true" || s === "ja" || s === "1" || s === "y";
  }

  function scriptBlob(doc) {
    let blob = "";
    const scripts = doc.scripts ? Array.from(doc.scripts) : Array.from(doc.querySelectorAll?.("script") ?? []);
    for (const script of scripts) {
      const text = script.textContent || "";
      if (!text || text.length > 600000) continue;
      blob += `\n${text}`;
      if (blob.length > 1800000) break;
    }
    return blob;
  }

  /** The balanced `{ … }` text after `name`, or null. Not parsed: IS24 also writes JS literals with `undefined`. */
  function assignedSource(source, name) {
    const idx = source.indexOf(name);
    if (idx < 0) return null;
    const start = source.indexOf("{", idx);
    if (start < 0 || start - idx > 40) return null;
    let depth = 0;
    let inString = false;
    let quote = "";
    let escaped = false;
    for (let i = start; i < source.length; i += 1) {
      const char = source[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === quote) inString = false;
        continue;
      }
      if (char === '"' || char === "'") {
        inString = true;
        quote = char;
        continue;
      }
      if (char === "{") depth += 1;
      else if (char === "}") {
        depth -= 1;
        if (depth === 0) return source.slice(start, i + 1);
      }
    }
    return null;
  }

  function assignedObject(source, name) {
    const text = assignedSource(source, name);
    if (text == null) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  function regexFields(source) {
    const out = {};
    const quoted = /["']?(obj_[A-Za-z0-9_]+|geo_[A-Za-z0-9_]+)["']?\s*[:=]\s*["']([^"']{0,240})["']/g;
    const numeric = /["']?(obj_[A-Za-z0-9_]+|geo_[A-Za-z0-9_]+)["']?\s*[:=]\s*(-?\d+(?:\.\d+)?)/g;
    let match;
    while ((match = quoted.exec(source))) out[match[1]] = match[2];
    while ((match = numeric.exec(source))) {
      if (out[match[1]] == null) out[match[1]] = match[2];
    }
    return out;
  }

  function walkJson(node, out, depth) {
    if (!node || depth > 7) return;
    if (Array.isArray(node)) {
      for (const item of node) walkJson(item, out, depth + 1);
      return;
    }
    if (typeof node !== "object") return;
    const keys = Object.keys(node);
    if (keys.length && keys.length < 80) out.push(node);
    if (node.address && typeof node.address === "object") out.push(node.address);
    if (node.offers && typeof node.offers === "object") out.push(node.offers);
    for (const value of Object.values(node)) {
      if (value && typeof value === "object") walkJson(value, out, depth + 1);
    }
  }

  function jsonRecords(doc) {
    const out = [];
    const nodes = doc.querySelectorAll
      ? doc.querySelectorAll('script[type="application/ld+json"], script[type="application/json"]')
      : [];
    for (const script of nodes) {
      try {
        walkJson(JSON.parse(script.textContent || ""), out, 0);
      } catch {
        /* ignore broken blocks */
      }
    }
    return out;
  }

  function ownText(el) {
    let text = "";
    for (const node of el.childNodes || []) {
      if (node.nodeType === 3) text += node.textContent || "";
    }
    return text.replace(/\s+/g, " ").trim();
  }

  function siblingValue(el) {
    const next = el.nextElementSibling;
    if (next) {
      const text = (next.textContent || "").replace(/\s+/g, " ").trim();
      if (text && text.length < 160) return text;
    }
    const parent = el.parentElement;
    if (!parent) return "";
    const chunks = [];
    for (const child of parent.children || []) {
      if (child === el) continue;
      const text = (child.textContent || "").replace(/\s+/g, " ").trim();
      if (text && text.length < 160) chunks.push(text);
    }
    return chunks[0] || "";
  }

  function domRecord(doc) {
    const record = {};
    if (!doc.querySelectorAll) return record;
    const labels = [
      [/kaufpreis/, "priceEur"],
      [/kaltmiete/, "coldRentEur"],
      [/^(warmmiete|gesamtmiete)$/, "warmRentEur"],
      [/^kaution/, "depositEur"],
      [/wohnflaeche|wohnflache/, "livingAreaM2"],
      [/grundstuecksflaeche|grundstucksflache|grundstuck/, "plotAreaM2"],
      [/^zimmer$/, "rooms"],
      [/baujahr/, "yearBuilt"],
      [/modernisierung|sanierung/, "yearRefurbished"],
      [/energieeffizienzklasse/, "energyClass"],
      [/endenergie/, "energyKwh"],
      [/hausgeld/, "hausgeldEur"],
      [/kauferprovision|provision|maklerprovision|courtage/, "provisionText"],
      [/energietraeger|befeuerung|heizungsart|^heizung$/, "heating"],
      [/objektzustand|^zustand$/, "condition"],
      [/^etage$/, "floor"],
      [/^badezimmer$/, "bathrooms"],
      [/^schlafzimmer$/, "bedrooms"],
      [/garagestellplatzkaufpreis|stellplatzkaufpreis|garagekaufpreis/, "parkingPriceEur"],
      [/^(garage|stellplatz|garagestellplatz|garageparkplatz|tiefgarage|parkplatz)$/, "parkingText"],
      [/bezugsfrei/, "availableFrom"],
      [/heizungsart/, "heatingSystem"],
      [/energietraeger|befeuerung/, "energySource"],
    ];
    for (const el of doc.querySelectorAll("body *")) {
      const own = ownText(el);
      if (!own || own.length > 42) continue;
      const key = normKey(own);
      for (const [pattern, field] of labels) {
        if (record[field] != null || !pattern.test(key)) continue;
        const value = siblingValue(el);
        if (field === "depositEur") {
          const amount = depositAmount(value);
          if (amount != null) record[field] = amount;
        } else if (value) record[field] = value;
      }
    }
    return record;
  }


  /** Index of the closing quote of the JSON/JS string literal that opens at `from`, or -1. */
  function literalEnd(source, from) {
    let escaped = false;
    for (let i = from + 1; i < source.length; i += 1) {
      const char = source[i];
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') return i;
    }
    return -1;
  }

  function at(node, path) {
    let current = node;
    for (const key of path) {
      if (current == null || typeof current !== "object") return undefined;
      current = current[key];
    }
    return current;
  }

  function round5(n) {
    return Math.round(n * 1e5) / 1e5;
  }

  /** Area-weighted centre of a ring of [lng, lat] pairs. Falls back to the mean of the vertices. */
  function ringCentre(ring) {
    const pts = (ring || []).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (pts.length === 0) return null;
    const [ox, oy] = pts[0];
    let area = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const [x0, y0] = [pts[i][0] - ox, pts[i][1] - oy];
      const [x1, y1] = [pts[(i + 1) % pts.length][0] - ox, pts[(i + 1) % pts.length][1] - oy];
      const cross = x0 * y1 - x1 * y0;
      area += cross;
      cx += (x0 + x1) * cross;
      cy += (y0 + y1) * cross;
    }
    if (Math.abs(area) < 1e-14) {
      const mean = pts.reduce((sum, p) => [sum[0] + p[0], sum[1] + p[1]], [0, 0]);
      return { longitude: round5(mean[0] / pts.length), latitude: round5(mean[1] / pts.length) };
    }
    return { longitude: round5(ox + cx / (3 * area)), latitude: round5(oy + cy / (3 * area)) };
  }

  /** GeoJSON geometry to one point. A Point is the place itself; a polygon is only the area it is in. */
  function geometryPoint(geometry) {
    if (!geometry || typeof geometry !== "object") return null;
    const coordinates = geometry.coordinates;
    if (geometry.type === "Point" && Array.isArray(coordinates)) {
      return { longitude: round5(coordinates[0]), latitude: round5(coordinates[1]), point: true };
    }
    const ring = geometry.type === "MultiPolygon" ? at(coordinates, [0, 0]) : geometry.type === "Polygon" ? at(coordinates, [0]) : null;
    const centre = ringCentre(ring);
    return centre ? { ...centre, point: false } : null;
  }

  /** Immowelt ships the whole exposé as a JSON string inside JSON.parse("…") in a script tag. */
  function immoweltClassified(doc) {
    const scripts = doc.querySelectorAll ? Array.from(doc.querySelectorAll("script")) : [];
    const marker = /__UFRN_LIFECYCLE_SERVERREQUEST__"\]\s*=\s*JSON\.parse\(\s*(?=")/;
    for (const script of scripts) {
      const text = script.textContent || "";
      const match = marker.exec(text);
      if (!match) continue;
      const open = match.index + match[0].length;
      const close = literalEnd(text, open);
      if (close < 0) continue;
      try {
        const root = JSON.parse(JSON.parse(text.slice(open, close + 1)));
        for (const value of Object.values(root || {})) {
          if (value && typeof value === "object" && value.data && value.data.classified) return value.data.classified;
        }
      } catch {
        /* a changed page layout is not an error, the other collectors still run */
      }
    }
    return null;
  }

  function immoweltRecord(c) {
    const record = {};
    const sale = String(at(c, ["rawData", "distributionType"]) ?? "").toUpperCase() !== "RENT";
    const track = at(c, ["tracking", "av_items", 0]) || {};
    const cfg = at(c, ["advertising", "tracking_config"]) || {};
    const sections = c.sections || {};
    const amount = (value) => {
      const n = Number(value);
      return Number.isFinite(n) && n > 0 ? n : null;
    };
    const price = amount(track.price) ?? amount(at(sections, ["mortgage", "price"]));
    if (sale) {
      record.purchasePrice = price;
      if (price == null) {
        const priceText =
          at(sections, ["price", "base", "main", "value", "main", "value"]) ??
          at(sections, ["hardFacts", "price", "formatted"]) ??
          at(sections, ["hardFacts", "price", "value"]);
        if (typeof priceText === "string" && /anfrage/i.test(priceText)) record.purchasePrice = priceText;
      }
    } else {
      record.baseRent = price;
      const costs = sections.price || {};
      const entries = [costs.base?.main, ...(costs.base?.details || [])];
      for (const item of costs.additional || []) entries.push({ label: { main: typeof item.label === "string" ? item.label : item.label?.main }, value: { main: { value: item.text } } });
      for (const component of costs.components || []) {
        for (const unit of component.units || []) {
          if (unit.main?.price) entries.push(unit.main.price);
          for (const detail of unit.details || []) entries.push(...(detail.prices || []));
        }
      }
      for (const entry of entries) {
        const label = normKey(entry?.label?.main ?? "");
        const value = entry?.value?.main?.value;
        if (label === "kaltmiete") {
          const parsed = parseDeNumber(value);
          if (parsed != null) record.baseRent = parsed;
          else if (record.baseRent == null && typeof value === "string" && /anfrage/i.test(value)) record.baseRent = value;
        }
        if (label === "warmmiete" || label === "gesamtmiete") record.warmRentEur = parseDeNumber(value) ?? record.warmRentEur;
        if (label === "kaution" && record.depositEur == null) record.depositEur = depositAmount(value);
      }
      // Some rentals state the total only in the description. Read a labelled euro
      // amount, never infer it by adding costs (heating or parking may be extra).
      const description = at(sections, ["mainDescription", "description"]) ?? at(sections, ["description", "description"]);
      const total = /(?:^|\n)\s*(?:Warmmiete|Gesamtmiete)\s*:\s*(\d[\d.,\u00a0 ]*)\s*(?:€|EUR\b)/i;
      const match = total.exec(String(description ?? ""));
      if (record.warmRentEur == null && match) record.warmRentEur = parseDeNumber(match[1]);
    }
    record.livingSpace = amount(cfg.Wohnflaeche);
    record.noRooms = amount(cfg.Raeume);
    record.immotype = at(c, ["rawData", "propertyType"]);
    record.marketingType = at(c, ["rawData", "distributionType"]);
    record.externalId = at(c, ["metadata", "legacyId"]);
    record.listingTitle = at(sections, ["description", "headline"]) ?? at(sections, ["mainDescription", "headline"]);
    record.description = at(sections, ["mainDescription", "description"]) ?? at(sections, ["description", "description"]);
    const address = at(sections, ["location", "address"]) || {};
    record.city = address.city;
    record.postalCode = address.zipCode;
    record.district = address.district;
    record.state = cfg.Bundesland;
    const geometry = geometryPoint(at(sections, ["location", "geometry"]));
    if (geometry) {
      record.latitude = geometry.latitude;
      record.longitude = geometry.longitude;
      record.locationPrecision = geometry.point && at(sections, ["location", "isAddressPublished"]) === true ? "exact" : "approximate";
    }
    record.commissionText = at(sections, ["price", "base", "commissionFee", "value"]);
    record.condition = track.building_state;
    const energy = at(sections, ["energy"]) || {};
    for (const feature of energy.features || []) {
      if (feature.type === "yearOfConstruction") record.yearConstructed = feature.value;
      if (feature.type === "heatingSystem") record.heating = feature.value;
    }
    const cert = at(energy, ["certificates", 0]) || {};
    const scale = at(cert, ["scales", 0]) || {};
    record.energyEfficiencyClass = at(scale, ["efficiencyClass", "rating"]);
    record.thermalCharacteristic = at(scale, ["values", 0, "value"]);
    for (const feature of cert.features || []) {
      if (feature.type === "basedOn") record.buildingEnergyRatingType = feature.value;
    }
    const elements = [];
    const parking = [];
    let bathrooms = null;
    for (const category of at(sections, ["features", "details", "categories"]) || []) {
      for (const element of category.elements || []) {
        if (element.icon === "floors") record.floor = element.value;
        else if (element.value) elements.push(String(element.value));
        if (element.icon === "parking-lots" && element.value) parking.push(String(element.value));
        const bath = /^(\d{1,2})\s*badezimmer/i.exec(String(element.value ?? ""));
        if (bath) bathrooms = Number(bath[1]);
      }
    }
    if (elements.length) record.features = elements.join(" · ");
    // The stock line ("1 Stellplatz") carries the count; the feature carries the kind.
    const note = at(sections, ["price", "note"]);
    if (/stellpl|garage|carport|parkpl/i.test(String(note ?? ""))) parking.push(String(note));
    if (parking.length) record.parkingText = parking.join(", ");
    for (const feature of energy.features || []) {
      if (feature.type === "energySource") record.energySource = feature.value;
      if (feature.type === "heatingSystem") record.heatingSystem = feature.value;
    }
    const extended = String(at(sections, ["extendedInfoDescription", "description"]) ?? "");
    if (bathrooms == null) {
      const found = /Anzahl der Badezimmer:\s*(\d{1,2})/i.exec(extended);
      if (found) bathrooms = Number(found[1]);
    }
    record.bathrooms = bathrooms;
    record.bedrooms = amount(cfg.Schlafzimmer);
    record.descriptionObject = at(sections, ["mainDescription", "description"]);
    record.descriptionLocation = at(sections, ["areaDescription", "description"]);
    record.descriptionOther = extended || null;
    record.descriptionFurnishing = at(sections, ["features", "details", "additionalText"]);
    record.listedAt = at(c, ["metadata", "creationDate"]);
    record.portalPreviousPriceEur = at(sections, ["hardFacts", "price", "previousPrice"]);
    const market = at(sections, ["priceComparison", "data"]) || {};
    record.portalMarketEurPerM2 = market.value;
    record.portalMarketLowEurPerM2 = market.low;
    record.portalMarketHighEurPerM2 = market.high;
    return record;
  }

  /** Label and value pairs as Immowelt shows them. Category titles label the feature lines. */
  function immoweltDetails(c) {
    const pairs = [];
    const sections = c.sections || {};
    for (const category of at(sections, ["features", "details", "categories"]) || []) {
      for (const element of category.elements || []) {
        if (category.title && element.value) pairs.push({ label: cleanText(category.title), value: cleanText(element.value) });
      }
    }
    for (const feature of at(sections, ["energy", "features"]) || []) {
      if (feature.label && feature.value) pairs.push({ label: cleanText(feature.label), value: cleanText(feature.value) });
    }
    const fee = at(sections, ["price", "base", "commissionFee"]);
    if (fee && fee.value) pairs.push({ label: cleanText(at(fee, ["label"]) || "Provision"), value: cleanText(fee.value) });
    return pairs;
  }

  /** Same quotas as the server: photos and plans are capped apart, so many photos never push the plans out. */
  const PHOTOS_MAX = 30;
  const PLANS_MAX = 10;
  /** Same hosts as IMAGE_HOSTS in src/domain/types.ts. The server is the gate; this keeps a stray URL out of the payload. */
  const IMAGE_HOSTS = ["pictures.immobilienscout24.de", "mms.immowelt.de"];

  /** Same picture, different size variant: key on the id in the path when there is one. */
  function imageKey(url) {
    const found = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(url);
    return found ? found[1].toLowerCase() : url;
  }

  function withinQuota(list, kind) {
    return list.filter((image) => image.kind === kind).length < (kind === "floorplan" ? PLANS_MAX : PHOTOS_MAX);
  }

  function addImage(list, seen, url, caption, kind) {
    const href = typeof url === "string" ? url.trim() : "";
    if (!/^https:\/\//.test(href)) return;
    if (!withinQuota(list, kind)) return;
    try {
      if (!IMAGE_HOSTS.includes(new URL(href).hostname)) return;
    } catch {
      return;
    }
    const key = imageKey(href);
    if (seen.has(key)) return;
    seen.add(key);
    list.push({ url: href, caption: cleanText(caption).slice(0, 120) || null, kind });
  }

  function immoweltImages(c) {
    const list = [];
    const seen = new Set();
    const medias = at(c, ["domains", "medias"]) || {};
    for (const image of medias.images || []) addImage(list, seen, image.url, image.description, "photo");
    for (const plan of medias.floorplans || []) addImage(list, seen, plan.url, plan.description, "floorplan");
    return list;
  }

  /** The gallery marks plans as FLOORPLAN. The documents list repeats them, so it only fills a gap. */
  function is24Images(blob) {
    const list = [];
    const seen = new Set();
    const gallery = assignedObject(blob, "galleryData");
    for (const image of (gallery && gallery.images) || []) {
      const kind = image.type === "FLOORPLAN" ? "floorplan" : "photo";
      if (image.type && image.type !== "PICTURE" && image.type !== "FLOORPLAN") continue;
      addImage(list, seen, image.fullSizePictureUrl || image.galleryPictureUrl, image.caption, kind);
    }
    const links = assignedObject(blob, '"linksAndDocuments"');
    for (const item of (links && links.items) || []) {
      if (item.floorPlan === true) addImage(list, seen, item.url, item.caption, "floorplan");
    }
    return list;
  }

  /** The dt/dd pairs ImmoScout24 renders. Soft hyphens and long explanations are dropped. */
  function dlPairs(doc) {
    const pairs = [];
    if (!doc.querySelectorAll) return pairs;
    for (const dt of doc.querySelectorAll("dt")) {
      const dd = dt.nextElementSibling;
      if (!dd || String(dd.tagName).toLowerCase() !== "dd") continue;
      // ImmoScout24 tags every exposé fact with an is24qa- class. Other lists on the page (agent, cookies) have none.
      if (!String(dt.className || "").includes("is24qa-")) continue;
      const label = cleanText(dt.textContent);
      const value = cleanText(dd.textContent);
      if (!label || !value || label.length > 80 || value.length > 200) continue;
      pairs.push({ label, value });
      if (pairs.length >= 40) break;
    }
    return pairs;
  }

  /** IS24 keeps the point, the town and the gallery in JS literals next to keyValues. Read by path: bbox corners share the key names. */
  function is24Record(blob) {
    const record = {};
    const map = assignedObject(blob, '"exposeMap"');
    const location = map && map.location;
    if (location && location.coordinateAvailable !== false) {
      const latitude = parseCoordinate(location.latitude);
      const longitude = parseCoordinate(location.longitude);
      if (latitude != null && longitude != null) {
        record.latitude = latitude;
        record.longitude = longitude;
        record.locationPrecision = location.showFullAddress === true ? "exact" : "approximate";
      }
    }
    // `locationAddress: null` must not make the scan pick up whatever object comes next.
    const addressAt = blob.indexOf("locationAddress");
    const address = addressAt >= 0 && /^locationAddress"?\s*:\s*\{/.test(blob.slice(addressAt, addressAt + 40))
      ? assignedSource(blob, "locationAddress")
      : null;
    if (address) {
      const text = (name) => {
        const match = address.match(new RegExp(`\\b${name}:\\s*"([^"]{0,120})"`));
        return match ? match[1] : null;
      };
      record.city = text("city");
      record.street = text("street");
      record.houseNumber = text("houseNumber");
    }
    const content = assignedObject(blob, '"exposeContent"');
    if (content) {
      if (content.objectDescription) record.descriptionObject = content.objectDescription;
      if (content.furnishingDescription) record.descriptionFurnishing = content.furnishingDescription;
      if (content.locationDescription) record.descriptionLocation = content.locationDescription;
      if (content.otherDescription) record.descriptionOther = content.otherDescription;
    }
    return record;
  }

  function detect(href) {
    let url;
    try {
      url = new URL(href);
    } catch {
      return null;
    }
    const host = url.hostname.replace(/^www\./, "");
    if (host === "immobilienscout24.de" || host.endsWith(".immobilienscout24.de")) {
      const match = url.pathname.match(/\/expose\/(\d+)/);
      if (!match) return null;
      return { source: "immobilienscout24", externalId: match[1] };
    }
    if (host === "immowelt.de" || host.endsWith(".immowelt.de")) {
      if (!/\/expose\//.test(url.pathname)) return null;
      const parts = url.pathname.split("/").filter(Boolean);
      return { source: "immowelt", externalId: parts[parts.length - 1] || null };
    }
    // One plot is /<town>/<area>/<plot>. Its id is on the page, not in the address.
    if (host === "baupilot.com" && url.pathname.split("/").filter(Boolean).length === 3) {
      return { source: "baupilot", externalId: null };
    }
    return null;
  }

  function hostOf(href) {
    try {
      return new URL(href).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  }

  function notAListing(href) {
    const host = hostOf(href);
    if (host === "baupilot.com") return BAUPILOT_REFUSAL;
    // On one of these two portals the person is on a results page; anywhere else, name everything that can be saved.
    return /(^|\.)(immobilienscout24|immowelt)\.de$/.test(host)
      ? "Open a single listing on ImmoScout24 or Immowelt, not a results page."
      : "Open a single listing on ImmoScout24, Immowelt or baupilot.com, not a results page.";
  }

  function parseProvision(text, hasCourtage) {
    const flag = String(hasCourtage ?? "").toLowerCase();
    if (flag === "no" || flag === "false" || flag === "nein") {
      return { percent: 0, text: text ? String(text) : "provisionsfrei" };
    }
    const raw = text == null ? "" : String(text).replace(/\s+/g, " ").trim();
    if (/provisionsfrei|courtagefrei|keine provision|ohne makler/i.test(raw)) return { percent: 0, text: raw };
    const match = raw.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s*%/);
    if (!match) return { percent: null, text: raw || null };
    let percent = Number(match[1].replace(",", "."));
    if (/zzgl\.?\s*mwst/i.test(raw)) percent = Math.round(percent * 1.19 * 100) / 100;
    if (percent > 4.5 && /50\s*%|haelftig|hälftig|je haelfte|je hälfte/i.test(raw)) {
      percent = Math.round((percent / 2) * 100) / 100;
    }
    return { percent, text: raw };
  }

  function energyClass(value) {
    if (value == null) return null;
    const text = String(value).toUpperCase().replaceAll(" ", "").replace("A_PLUS", "A+").replace("APLUS", "A+");
    const match = text.match(/A\+|A|B|C|D|E|F|G|H/);
    return match ? match[0] : null;
  }

  function energyCert(value) {
    const text = String(value ?? "").toLowerCase();
    if (!text) return null;
    if (text.includes("bedarf") || text.includes("required") || text.includes("demand")) return "bedarf";
    if (text.includes("verbrauch") || text.includes("consum")) return "verbrauch";
    return null;
  }

  function heatingLabel(firing, heatingType, freeText) {
    if (freeText && /[a-zäöü]/i.test(String(freeText)) && !/^obj_/.test(String(freeText))) {
      const text = String(freeText).trim();
      if (text && !/^[a-z0-9_]+$/.test(text)) return text.slice(0, 120);
    }
    const blob = `${firing ?? ""} ${heatingType ?? ""}`.toLowerCase();
    const fuel = blob.includes("heat_pump") || blob.includes("heatpump") || blob.includes("waermepumpe")
      ? "Wärmepumpe"
      : blob.includes("district") || blob.includes("fern")
        ? "Fernwärme"
        : blob.includes("oil") || blob.includes("oel") || blob.includes("öl")
          ? "Öl"
          : blob.includes("pellet") || blob.includes("wood") || blob.includes("holz")
            ? "Holz"
            : blob.includes("electric") || blob.includes("strom") || blob.includes("night")
              ? "Strom"
              : blob.includes("gas")
                ? "Gas"
                : "";
    const system = blob.includes("night")
      ? "Nachtspeicher"
      : blob.includes("floor")
        ? "Fußbodenheizung"
        : blob.includes("central") || blob.includes("zentral")
          ? "Zentralheizung"
          : "";
    if (fuel === "Strom" && system === "Nachtspeicher") return "Nachtspeicher";
    return [fuel, system].filter(Boolean).join("-") || (freeText ? String(freeText).slice(0, 120) : null);
  }

  function conditionLabel(value) {
    const text = String(value ?? "").toLowerCase();
    if (!text) return null;
    const map = [
      ["mint", "Erstbezug"],
      ["first_time", "Erstbezug"],
      ["fully_renovated", "Vollsaniert"],
      ["refurbished", "Refurbished"],
      ["modernized", "Modernized"],
      ["well_kept", "Well kept"],
      ["need_of_renovation", "Needs renovation"],
      ["ripe_for_demolition", "Ready for demolition"],
    ];
    for (const [needle, label] of map) {
      if (text.includes(needle)) return label;
    }
    if (/^[a-z0-9_]+$/.test(text)) return text.replaceAll("_", " ");
    return String(value).slice(0, 80);
  }

  function cleanText(value) {
    return String(value ?? "").replace(/\u00ad/g, "").replace(/\s+/g, " ").trim();
  }

  /** Same fuel mapping as `energySourceOf` in src/domain/ingest.ts. Change them together. */
  function energySourceOf(value) {
    const raw = cleanText(value);
    if (!raw || ABSENT.test(raw)) return null;
    const text = raw.toLowerCase();
    if (text.includes("pellet")) return "Pellets";
    if (/holz|wood|hackschnitzel/.test(text)) return "Holz";
    if (/w(ä|ae|a)rmepumpe|heat.?pump/.test(text)) return "Wärmepumpe";
    if (/erdw(ä|ae|a)rme|geotherm/.test(text)) return "Erdwärme";
    if (/fernw|fern-|district/.test(text)) return "Fernwärme";
    if (/(^|[^a-zäöü])(öl|oel|oil)([^a-zäöü]|$)|heiz(ö|oe)l/.test(text)) return "Öl";
    if (text.includes("gas")) return "Gas";
    if (/strom|electric|nachtspeicher|night/.test(text)) return "Strom";
    if (text.includes("solar")) return "Solar";
    return raw.slice(0, 60);
  }

  /** A copy of `HYPOTHETICAL` in src/domain/describe.ts. Change them together. */
  const HYPOTHETICAL = /\b(geeignet|vorbereitet|vorbereitung|nachr(ü|ue)stbar|nachr(ü|ue)stung|m(ö|oe)glich|m(ö|oe)glichkeit|optional|auf wunsch|denkbar|k(ö|oe)nnte|k(ö|oe)nnen|kann|geplant|plant)\b/i;
  const FLAG_MENTION = {
    leasehold: /erbbaurecht|erbpacht/gi,
    monument: /denkmalschutz|denkmalgesch(ü|ue)tzt/gi,
    tenantOccupied: /\bvermietet\b/gi,
  };
  /** "kein", "ohne": up to two words of the same clause may stand between it and the mention. A lone dash is no word. */
  const NEGATED_BEFORE = /\b(kein|keine|keinen|keinem|keiner|ohne|frei von)\s+(?:[^\s,;.!?:]*[\p{L}\d][^\s,;.!?:]*\s+){0,2}$/iu;
  const PAST_TENANCY = /\b(war|zuletzt|ehemals|früher|vormals)\b/i;

  /** A copy of `sentences` in src/domain/describe.ts. Change them together. */
  function sentences(text) {
    return text
      // A sentence ends before a capital. "ca. 2015" and "ca. im Jahr" do not end one.
      .split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ])|\n+/)
      .map((part) => part.replace(/\s+/g, " ").trim())
      .filter((part) => part.length > 0);
  }

  /** Same rule as `flagSentence` in src/domain/describe.ts. Change them together. */
  function flagSentence(text, flag) {
    // A line that ends in a negation goes on in the next one. A list value ("Provision: keine") ends there.
    const unwrapped = String(text ?? "")
      .replace(/\r\n?/g, "\n")
      .replace(/(?<!:[ \t]*)\b(nicht|nicht unter|kein|keine|keinen|keinem|keiner|ohne|frei von)[ \t]*\n[ \t]*/gi, "$1 ");
    for (const sentence of sentences(unwrapped)) {
      // A plan or a possibility says nothing about a listing or a tenancy. A leasehold "can be extended" and still is one.
      if (flag !== "leasehold" && HYPOTHETICAL.test(sentence)) continue;
      for (const match of sentence.matchAll(FLAG_MENTION[flag])) {
        const before = sentence.slice(0, match.index);
        const clause = before.split(/[;,]|\bund\b|\bsowie\b/i).at(-1) ?? "";
        // The word holding the mention may be a compound ("Bodendenkmalschutz"), so it is not one of the words between.
        if (NEGATED_BEFORE.test(clause.replace(/[^\s([]*$/, "")) || /\bnicht\b/i.test(clause)) continue;
        if (flag === "tenantOccupied" && PAST_TENANCY.test(clause)) continue;
        return sentence;
      }
    }
    return null;
  }

  /** A copy of `flagFromText` in src/domain/describe.ts. Change them together. */
  function flagFromText(text, flag) {
    return flagSentence(text, flag) != null;
  }

  /** The installation, not the fuel. IS24 keys are snake_case English, Immowelt text is already German. */
  function heatingSystemOf(value) {
    const raw = cleanText(value);
    if (!raw || ABSENT.test(raw)) return null;
    const text = raw.toLowerCase();
    if (text.includes("self_contained") || text.includes("etagen")) return "Etagenheizung";
    if (text.includes("central") || text.includes("zentral")) return "Zentralheizung";
    if (text.includes("floor") || text.includes("fu\u00dfboden") || text.includes("fussboden")) return "Fußbodenheizung";
    if (text.includes("stove") || text.includes("ofen")) return "Ofenheizung";
    if (text.includes("district") || text.includes("fern")) return "Fernwärme";
    if (/^[a-z0-9_]+$/.test(text)) return null;
    return raw.slice(0, 80);
  }

  /** "2 Stellplätze", "Außen-Stellplatz", "Tiefgarage" to a count and a type. Neither is guessed. */
  function parkingFrom(value) {
    const text = cleanText(value).toLowerCase();
    if (!text) return { spaces: null, type: null };
    const counted = text.match(/(\d{1,2})\s*(?:x\s*)?[a-zäöüß-]*?(?:stellpl|garage|carport|parkpl)/);
    const spaces = counted ? Number(counted[1]) : null;
    let type = null;
    if (/tiefgarage|underground/.test(text)) type = "underground";
    else if (text.includes("carport")) type = "carport";
    else if (text.includes("garage")) type = "garage";
    else if (/au(ß|ss)en|freiplatz|outdoor|stellplatz|stellpl(ä|ae)tze|parkplatz/.test(text)) type = "outdoor";
    return { spaces: spaces != null && spaces > 0 ? spaces : null, type };
  }

  function wholeNumber(value, max) {
    const n = parseDeNumber(value);
    return n != null && Number.isInteger(n) && n > 0 && n <= max ? n : null;
  }

  function positive(value) {
    const n = parseDeNumber(value);
    return n != null && n > 0 ? n : null;
  }

  function depositAmount(value) {
    // Do not read a multiple ("3 Kaltmieten") or mixed prose as a euro amount.
    if (value == null || !/^\d[\d.,\s]*(?:€|EUR)?$/i.test(String(value).trim())) return null;
    return parseDeNumber(value);
  }

  function buildListing(records, page) {
    const detected = detect(page.href);
    if (!detected) {
      return { ok: false, reason: notAListing(page.href) };
    }
    const rawPrice = pick(records, ["objpurchaseprice", "purchaseprice", "kaufpreis", "buyprice"]);
    const rawColdRent = pick(records, ["objbaserent", "baserent", "kaltmiete", "coldrent", "coldrenteur"]);
    const price = parseDeNumber(rawPrice);
    const coldRent = parseDeNumber(rawColdRent);
    const living = parseDeNumber(pick(records, ["objlivingspace", "livingspace", "livingarea", "wohnflaeche", "floorsize", "livingaream2"]));
    const plot = parseDeNumber(pick(records, ["objplotarea", "objlotarea", "plotarea", "lotarea", "grundstuecksflaeche", "plotaream2"]));
    const rooms = parseDeNumber(pick(records, ["objnorooms", "norooms", "numberofrooms", "rooms", "zimmer"]));
    const immotype = pick(records, ["objimmotype", "immotype", "estatetype", "propertytype"]);
    const marketing = pick(records, ["objmarketingtype", "marketingtype", "listingkind"]);
    const blob = `${immotype ?? ""} ${marketing ?? ""}`.toLowerCase();
    let listingKind = "sale";
    if ((blob.includes("miete") || blob.includes("rent")) && !blob.includes("kauf") && !blob.includes("purchase")) {
      listingKind = "rent";
    }
    if (blob.includes("kauf") || blob.includes("purchase") || blob.includes("buy")) listingKind = "sale";
    if (price == null && coldRent != null && listingKind !== "sale") listingKind = "rent";
    if (price != null) listingKind = "sale";
    const onRequest = (value) => typeof value === "string" && /anfrage/i.test(value);
    const priceOnRequest =
      listingKind === "rent" ? onRequest(rawColdRent) : onRequest(rawPrice ?? pick(records, ["priceeur"]));
    let propertyType = "other";
    if (blob.includes("wohn") || blob.includes("apartment")) propertyType = "apartment";
    else if (blob.includes("zinshaus") || blob.includes("multi")) propertyType = "multi";
    else if (blob.includes("grund") || blob.includes("plot") || /\bland\b/.test(blob)) propertyType = "land";
    else if (blob.includes("haus") || blob.includes("house")) propertyType = "house";
    if (propertyType === "other") {
      if (plot != null && plot >= 150) propertyType = "house";
      else if (living != null) propertyType = "apartment";
    }
    const firing = pick(records, ["objfiringtypes", "firingtypes"]);
    const heatingType = pick(records, ["objheatingtype", "heatingtype", "heizungsart"]);
    const heatingFree = pick(records, ["heating", "heizung", "energietraeger"]);
    // obj_courtage is a bare y/n flag on the current IS24 layout and could be text on an older one.
    const courtageRaw = pick(records, ["objcourtage"]);
    const courtageIsFlag = /^(y|n|yes|no|ja|nein|true|false)$/i.test(String(courtageRaw ?? "").trim());
    const provision = parseProvision(
      pick(records, ["courtage", "provisiontext", "commissiontext", "kauferprovision", "maklerprovision"]) ?? (courtageIsFlag ? null : courtageRaw),
      pick(records, ["objhascourtage", "hascourtage"]) ?? (courtageIsFlag ? courtageRaw : null),
    );
    const service = parseDeNumber(pick(records, ["objservicecharge", "servicecharge"]));
    const hausgeld = parseDeNumber(pick(records, ["hausgeld", "hausgeldeur"])) ?? (listingKind === "sale" ? service : null);
    const floor = pick(records, ["objfloor", "floor", "etage"]);
    const floors = pick(records, ["objnumberoffloors", "numberoffloors"]);
    const floorText = floor ? (floors ? `${floor} von ${floors}` : String(floor)) : null;
    const longText = (value) => {
      const text = String(value ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
      return text ? text.slice(0, 6000) : null;
    };
    const descriptionParts = {
      // Only the collected description. The meta description is a teaser and must not stand in for the text.
      object: longText(pick(records, ["descriptionobject", "objdescription"])),
      furnishing: longText(pick(records, ["descriptionfurnishing"])),
      location: longText(pick(records, ["descriptionlocation"])),
      other: longText(pick(records, ["descriptionother"])),
    };
    const hasDescription = Object.values(descriptionParts).some((part) => part != null);
    // The collected description comes first; the meta description or page text only fills a gap.
    const rawDescription = String(descriptionParts.object ?? pick(records, ["objdescription", "description", "snippet"]) ?? page.text ?? "");
    const description = rawDescription.replace(/\s+/g, " ").trim();
    const parking = parkingFrom(pick(records, ["parkingtext"]));
    const heatingSystem = heatingSystemOf(pick(records, ["heatingsystem"])) ?? heatingSystemOf(heatingType);
    const energySource = energySourceOf(pick(records, ["energysource"]) ?? firing);
    const detailPairs = Array.isArray(page.details) ? page.details.slice(0, 40) : [];
    // The quota is enforced here too, so a direct caller of buildListing gets the same invariant as the extractor.
    const imageList = [];
    for (const image of Array.isArray(page.images) ? page.images : []) {
      if (image && withinQuota(imageList, image.kind === "floorplan" ? "floorplan" : "photo")) imageList.push(image);
    }
    const leasehold = yes(pick(records, ["objleasehold", "leasehold", "erbpacht"])) || flagFromText(rawDescription, "leasehold");
    const monument = yes(pick(records, ["objlisted", "listed", "denkmal", "monument"])) || flagFromText(rawDescription, "monument");
    const rentedOut = yes(pick(records, ["objrented", "rented", "vermietet"])) || flagFromText(rawDescription, "tenantOccupied");
    const features = [];
    const featureMap = [
      ["objbalcony", "Balcony"],
      ["objgarden", "Garden"],
      ["objcellar", "Cellar"],
      ["objlift", "Lift"],
      ["objbuiltinkitchen", "Fitted kitchen"],
      ["objbarrierfree", "Step-free"],
    ];
    for (const [alias, label] of featureMap) {
      if (yes(pick(records, [alias]))) features.push(label);
    }
    const extraFeatures = pick(records, ["features"]);
    if (typeof extraFeatures === "string") {
      for (const part of extraFeatures.split(/[,·]/)) {
        const item = part.trim();
        if (item && !features.includes(item)) features.push(item);
      }
    }
    const titleSource = String(pick(records, ["listingtitle"]) ?? "") || page.title || String(pick(records, ["name", "title", "objtitle"]) ?? "");
    const title = titleSource
      .replace(/\s+/g, " ")
      .replace(/\s+bei ImmobilienScout24.*$/i, "")
      .replace(/\s+\|\s+Immowelt.*$/i, "")
      .trim()
      .slice(0, 180) || "Listing";
    let city = String(pick(records, ["objregio2", "addresslocality", "city", "stadt"]) ?? "").trim();
    let district = String(pick(records, ["objregio3", "district"]) ?? "").trim() || null;
    // IS24 puts the Kreis in regio2 for small towns and the town in regio3.
    if ((/kreis(?![a-zäöü])/i.test(city) || /^lkr\b/i.test(city)) && district) {
      city = district;
      district = null;
    }
    if (district && district.toLowerCase() === city.toLowerCase()) district = null;
    const precision = pick(records, ["locationprecision"]) === "approximate" ? "approximate" : "exact";
    const latitude = parseCoordinate(pick(records, ["latitude", "geolat", "objlat", "wgs84latitude"]));
    const longitude = parseCoordinate(pick(records, ["longitude", "geolong", "geolng", "objlong", "objlng", "wgs84longitude"]));
    const hasPoint = latitude != null && longitude != null
      && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180
      && !(Math.abs(latitude) < 1e-8 && Math.abs(longitude) < 1e-8);
    const street = joinStreet(
      pick(records, ["streetaddress", "street", "objstreet", "strasse"]),
      pick(records, ["housenumber", "objhousenumber", "streetnumber"]),
    );
    const year = (value) => {
      const n = parseDeNumber(value);
      return n != null && n >= 1600 && n <= 2100 ? Math.round(n) : null;
    };
    return {
      ok: true,
      listing: {
        v: 1,
        source: detected.source,
        sourceUrl: page.href,
        externalId: String(pick(records, ["objscoutid", "scoutid", "externalid"]) ?? detected.externalId ?? "") || null,
        scrapedAt: new Date().toISOString(),
        title,
        priceEur: listingKind === "rent" ? coldRent ?? price : price,
        priceOnRequest,
        livingAreaM2: living,
        plotAreaM2: plot,
        rooms,
        city,
        district,
        postalCode: String(pick(records, ["objzipcode", "geoplz", "postalcode", "postcode", "plz"]) ?? "").replace(/\s/g, "") || null,
        state: String(pick(records, ["objregio1", "addressregion", "state", "bundesland"]) ?? "").trim() || null,
        street,
        latitude: hasPoint ? latitude : null,
        longitude: hasPoint ? longitude : null,
        locationPrecision: hasPoint ? precision : null,
        propertyType,
        listingKind,
        yearBuilt: year(pick(records, ["objyearconstructed", "yearconstructed", "yearbuilt", "baujahr", "constructionyear"])),
        yearRefurbished: year(pick(records, ["objlastrefurbishment", "lastrefurbishment", "yearrefurbished"])),
        energyClass: energyClass(pick(records, ["objenergyefficiencyclass", "energyefficiencyclass", "energieeffizienzklasse", "energyclass"])),
        energyKwh: parseDeNumber(pick(records, ["objthermalcharacteristic", "thermalcharacteristic", "endenergieverbrauch", "endenergiebedarf", "energykwh"])),
        energyCert: energyCert(pick(records, ["objbuildingenergyratingtype", "buildingenergyratingtype", "objenergytype", "energycertificatetype", "energycert"])),
        heating: heatingLabel(firing, heatingType, heatingFree),
        hausgeldEur: hausgeld,
        coldRentEur: listingKind === "rent" ? coldRent ?? price : coldRent,
        warmRentEur: listingKind === "rent" ? parseDeNumber(pick(records, ["objtotalrent", "totalrent", "warmrenteur", "warmmiete", "gesamtmiete"])) : null,
        // A deposit stated in months is not an amount in euros.
        depositEur: listingKind === "rent" ? depositAmount(pick(records, ["depositeur", "deposit", "kaution"])) : null,
        provisionPercent: provision.percent,
        provisionText: provision.text,
        condition: conditionLabel(pick(records, ["objcondition", "condition", "objektzustand"])),
        floor: floorText,
        features: features.slice(0, 24),
        snippet: description.replace(/\s+/g, " ").trim().slice(0, 500),
        leasehold,
        groundRentEur: parseDeNumber(pick(records, ["objleaseholdpayment", "erbbauzins", "groundrent", "groundrenteur"])),
        monument,
        rentedOut,
        heatingSystem,
        energySource,
        parkingSpaces: parking.spaces,
        parkingType: parking.type,
        parkingPriceEur: positive(pick(records, ["parkingpriceeur"])),
        bathrooms: wholeNumber(pick(records, ["bathrooms"]), 30),
        bedrooms: wholeNumber(pick(records, ["bedrooms"]), 30),
        availableFrom: cleanText(pick(records, ["availablefrom"])).slice(0, 80) || null,
        listedAt: cleanText(pick(records, ["listedat"])) || null,
        portalPreviousPriceEur: positive(pick(records, ["portalpreviouspriceeur"])),
        portalMarketEurPerM2: positive(pick(records, ["portalmarketeurperm2"])),
        portalMarketLowEurPerM2: positive(pick(records, ["portalmarketloweurperm2"])),
        portalMarketHighEurPerM2: positive(pick(records, ["portalmarkethigheurperm2"])),
        // Left out when nothing was found, so a page that failed to load a section never blanks what is stored.
        ...(hasDescription ? { description: descriptionParts } : {}),
        ...(detailPairs.length > 0 ? { details: detailPairs } : {}),
        // Left out when none were found, so a gallery that had not loaded yet never blanks the stored images.
        ...(imageList.length > 0 ? { images: imageList } : {}),
      },
    };
  }

  function pageTitle(doc) {
    const h1 = doc.querySelector?.("h1")?.textContent;
    const og = doc.querySelector?.('meta[property="og:title"]')?.getAttribute("content");
    return (h1 || og || "").replace(/\s+/g, " ").trim();
  }

  function pageText(doc) {
    const main = doc.querySelector?.("main") || doc.body;
    return (main?.innerText || main?.textContent || "").slice(0, 5000);
  }

  const BAUPILOT_REFUSAL =
    "Open a single building plot on baupilot.com. The browser extension can save all available plots of a development area.";

  /** Telephone numbers and e-mail addresses a seller typed into a text are cut out, not sent. */
  function withoutContacts(text) {
    return String(text)
      .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "…")
      .replace(/\b(Tel(?:efon)?|Fax|Mobil|Fon)\b([.:]*[ \t]*)\+?[(\d][\d ()\/-]{2,}\d/gi, "$1$2…")
      .replace(/(?<![\w.,\/])(?:\+\d{2}[ -]*(?:\(0\)[ -]*)?|\(?0)[1-9]\d{1,4}\)?[ \/-]*\d{2,}(?:[ -]?\d+)*/g,
        // Fewer than seven digits is a postal code such as 01067, not a number to call.
        (found) => (found.replace(/\D/g, "").length >= 7 ? "…" : found));
  }

  /** Text of an element with its paragraphs and line breaks kept. */
  function blockText(node) {
    if (node.nodeType === 3) return (node.textContent || "").replace(/\s+/g, " ");
    const tag = String(node.tagName || "").toUpperCase();
    if (tag === "BR") return "\n";
    if (tag === "SCRIPT" || tag === "STYLE") return "";
    const inner = Array.from(node.childNodes || []).map(blockText).join("");
    return /^(P|DIV|LI|UL|OL|H[1-6]|TR|TABLE)$/.test(tag) ? `\n${inner}\n` : inner;
  }

  /** What follows each heading that matches, up to the next heading. */
  function sectionText(doc, heading) {
    const parts = [];
    for (const title of doc.querySelectorAll("h2, h3, h4")) {
      if (!heading.test(cleanText(title.textContent))) continue;
      for (let next = title.nextElementSibling; next && !/^H[1-4]$/i.test(next.tagName); next = next.nextElementSibling) {
        parts.push(blockText(next));
      }
    }
    return parts.join("\n").replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n\n").trim();
  }

  /** The rows of the "Fakten" table as published. An icon-only cell reads as its title ("ja", "nein"). */
  function baupilotFacts(doc) {
    const heading = Array.from(doc.querySelectorAll("h3")).find((el) => cleanText(el.textContent) === "Fakten");
    let table = heading?.nextElementSibling;
    while (table && String(table.tagName).toUpperCase() !== "TABLE") table = table.nextElementSibling;
    const facts = [];
    for (const row of table ? table.querySelectorAll("tr") : []) {
      const [head, cell] = row.querySelectorAll("td, th");
      const label = cleanText(head?.textContent);
      // A contact row is never read.
      if (!label || !cell || /ansprechpartner|kontakt|telefon|e-?mail|\bfax\b/i.test(label)) continue;
      const value = cleanText(cell.textContent) || cleanText(cell.querySelector("[title]")?.getAttribute("title"));
      if (value) facts.push({ label, value: withoutContacts(value) });
    }
    return facts;
  }

  /** A municipality charges no commission. Anyone else's is unknown. */
  function municipalSeller(facts) {
    const seller = facts.find((row) => row.label === "Anbieter")?.value ?? "";
    return /^(Gemeinde|Gemeindeverwaltung|Stadt|Stadtverwaltung|Markt|Marktgemeinde|Landkreis|Landratsamt)(?![a-zäöüß])/i.test(seller);
  }

  /** Postal code, town and state from the breadcrumb and the region menu, which plot and area pages share. */
  function baupilotPlace(doc) {
    const crumbs = Array.from(doc.querySelectorAll(".breadcrumb a"));
    const place = crumbs.map((a) => /^(\d{5})\s+(.+)$/.exec(cleanText(a.textContent))).find(Boolean);
    // Postal codes starting 88 and 89 span two states, so the state comes from the region menu, not the server.
    const region = crumbs.map((a) => a.getAttribute("href")).find((path) => path?.startsWith("/region/"));
    const state = region
      ? Array.from(doc.querySelectorAll("[data-state]"))
          .find((entry) => Array.from(entry.querySelectorAll("a")).some((a) => a.getAttribute("href") === region))
          ?.getAttribute("data-state")
      : null;
    return { crumbs, postalCode: place?.[1], city: place?.[2], state };
  }

  /** `15.02.2027` as `2027-02-15`. Null for anything that is not a day that exists. */
  function isoDay(text) {
    const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?!\d)/.exec(cleanText(text));
    if (!match) return null;
    const iso = `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
    const time = Date.parse(`${iso}T00:00:00Z`);
    // A day that does not exist rolls into the next month.
    return !Number.isNaN(time) && new Date(time).toISOString().startsWith(iso) ? iso : null;
  }

  /** What the page's application link says after "Bewerbungsfrist:", or null without one. */
  function baupilotDeadline(doc) {
    return Array.from(doc.querySelectorAll("a"))
      .map((a) => /Bewerbungsfrist\s*:(.*)$/.exec(cleanText(a.textContent)))
      .find(Boolean)?.[1].trim() ?? null;
  }

  /**
   * The application deadline and the duty to build as payload fields. A page that says nothing about one leaves its key
   * out, so the server keeps what it has stored.
   */
  function plotTerms(doc, facts) {
    const terms = {};
    const deadline = baupilotDeadline(doc);
    if (deadline != null) terms.applicationDeadline = isoDay(deadline);
    const duty = facts.find((row) => row.label === "Bauzwang")?.value;
    if (duty != null) {
      const none = /^(nein|kein(e|er)?( bauzwang| bauverpflichtung)?|-|n\/a|keine angabe)\.?$/i.test(duty);
      terms.buildingObligation = none ? null : duty.slice(0, 300);
    }
    return terms;
  }

  /** One building plot on baupilot.com. The page has no JSON-LD and no coordinates, so it is read by its own markup. */
  function extractBaupilot(doc, href) {
    const refused = { ok: false, reason: BAUPILOT_REFUSAL };
    if (!detect(href)) return refused;
    const externalId = cleanText(doc.querySelector('[itemprop="identifier"]')?.textContent);
    if (!/^GR\d+$/.test(externalId)) return refused;

    const facts = baupilotFacts(doc);
    const fact = (label) => facts.find((row) => row.label === label)?.value ?? null;
    const offer = doc.querySelector('[itemprop="offers"]');

    // The meta tag is a plain decimal ("102315.00"), which the German parser must not see as a string.
    const meta = Number(doc.querySelector('meta[itemprop="price"]')?.getAttribute("content") || NaN);
    const shown = Array.from(offer?.querySelectorAll("strong") ?? []).find((el) => /kaufpreis/i.test(el.textContent || ""));
    const shownText = cleanText(shown?.querySelector("span")?.textContent ?? shown?.textContent);
    const price = meta > 0 ? meta : /anfrage/i.test(shownText) ? shownText : positive(shownText);

    const size = /Grundstücksgröße\s*:\s*(?:(?:ca\.?|circa)\s*)?([\d.,]+)\s*(?:qm|m²)/i.exec(cleanText(offer?.textContent));

    const { crumbs, postalCode, city, state } = baupilotPlace(doc);

    const details = [...facts];
    const add = (label, value) => {
      if (value) details.push({ label, value: withoutContacts(value) });
    };
    add("Bewerbungsfrist", /^\d{1,2}\.\d{1,2}\.\d{4}/.exec(baupilotDeadline(doc) ?? "")?.[0]);
    const title = pageTitle(doc);
    const area = crumbs.find((a) => /^\/(?!region\/)[^/]+\/[^/]+\/?$/.test(a.getAttribute("href") ?? ""));
    add("Baugebiet", cleanText(area?.textContent) || /Baugebiet\s+(.+)$/.exec(title)?.[1].replace(/^['„"]+|['“"]+$/g, ""));
    const included = Array.from(offer?.querySelectorAll("small") ?? [])
      .flatMap((el) => cleanText(el.textContent).split(/(?=\b(?:inkl|exkl|zzgl)\.)/))
      .filter((part) => part.startsWith("inkl."))
      .map((part) => part.slice(5).replace(/[\s,;.]+$/, "").trim())
      .filter(Boolean);
    add("Im Kaufpreis enthalten", included.join(", "));

    const marked = doc.querySelector('[itemprop="description"]:not(meta)');
    const object = marked ? blockText(marked) : sectionText(doc, /beschreibung/i);
    const record = {
      externalid: externalId,
      listingtitle: title,
      immotype: "land",
      marketingtype: "sale",
      purchaseprice: price,
      // parseDeNumber would keep the period of "ca." and read 499 as 0.499.
      plotarea: positive(fact("Fläche")?.replace(/^(?:ca\.?|circa)\s*/i, "")) ?? size?.[1],
      postalcode: postalCode,
      city,
      state,
      street: fact("Straße / Hausnummer"),
      leasehold: /erbbaurecht|erbpacht/i.test(fact("Angebotsart") ?? ""),
      descriptionobject: withoutContacts(object),
      descriptionlocation: withoutContacts(sectionText(doc, /^(lage\b|standort|umgebung)|lagebeschreibung/i)),
    };
    // No page text: it holds the contact box.
    const result = buildListing([record], { href, title, text: "", details });
    if (result.ok && municipalSeller(facts)) result.listing.provisionPercent = 0;
    if (result.ok) Object.assign(result.listing, plotTerms(doc, facts));
    return result;
  }

  /** `/<town>/<area>` or `/<town>/<area>/<plot>` on baupilot.com, as its path segments. Anything else is null. */
  function baupilotPath(href, base) {
    let url;
    try {
      url = new URL(href, base);
    } catch {
      return null;
    }
    if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
    if (url.hostname.replace(/^www\./, "") !== "baupilot.com") return null;
    return { url: `${url.origin}${url.pathname}`, parts: url.pathname.split("/").filter(Boolean) };
  }

  /** Marker points by plot number. The map script is read as text and never run. */
  function baupilotPoints(doc) {
    const points = new Map();
    for (const marker of scriptBlob(doc).split("L.marker(").slice(1)) {
      const at = /^\s*\[\s*convertToCoordinate\('([^']*)'\)\s*,\s*convertToCoordinate\('([^']*)'\)/.exec(marker);
      const id = /showTooltip\('(\d+)'\)/.exec(marker)?.[1];
      if (at && id) points.set(id, { latitude: at[1], longitude: at[2] });
    }
    return points;
  }

  /**
   * The available plots of the open development-area page. Each listing leaves out what only a plot page states
   * (description, details, images, snippet, flags, an unknown commission), so the server keeps what it has stored.
   */
  function extractBaupilotArea(doc, href) {
    const area = baupilotPath(href);
    if (area?.parts.length !== 2) return { ok: false, reason: "Open a development area page on baupilot.com." };
    const blocks = Array.from(doc.querySelectorAll('.plottooltip[id^="plottooltip-"]'));
    if (blocks.length === 0) return { ok: false, reason: "No plots found on this page." };

    const heading = doc.querySelector("h1");
    const title = cleanText(Array.from(heading?.childNodes ?? []).filter((node) => node.nodeType === 3).map((node) => node.textContent).join(""));
    const span = /^(\d{5})\s+(.+)$/.exec(cleanText(heading?.querySelector(".desc")?.textContent));
    const place = baupilotPlace(doc);
    const facts = baupilotFacts(doc);
    const municipal = municipalSeller(facts);
    // The page states both once, for all of its plots.
    const terms = plotTerms(doc, facts);
    const points = baupilotPoints(doc);
    const listings = new Map();
    let skipped = 0;
    for (const block of blocks) {
      const rows = new Map(
        Array.from(block.querySelectorAll("tr"), (row) => {
          const [head, cell] = row.querySelectorAll("td, th");
          return [cleanText(head?.textContent).replace(/\s*:$/, ""), cleanText(cell?.textContent)];
        }),
      );
      if (rows.get("Status") !== "verfügbar") {
        skipped += 1;
        continue;
      }
      const number = /^plottooltip-(\d+)$/.exec(block.id)?.[1];
      const link = baupilotPath(block.querySelector("a[href]")?.getAttribute("href") || null, href);
      const below = link?.parts.length === 3 && link.parts[0] === area.parts[0] && link.parts[1] === area.parts[1];
      if (!number || !below) continue;
      const name = rows.get("Grundstück");
      const price = rows.get("Preis") ?? "";
      const record = {
        externalid: `GR${number}`,
        listingtitle: [name, title].filter(Boolean).join(" - "),
        immotype: "land",
        marketingtype: "sale",
        purchaseprice: /anfrage/i.test(price) ? price : positive(price),
        // "452 m<sup>2</sup>" reads as "452 m2", whose 2 is not part of the size.
        plotarea: positive(/([\d.,]+)\s*(?:m|qm)/i.exec(rows.get("Größe") ?? "")?.[1]),
        postalcode: place.postalCode ?? span?.[1],
        city: place.city ?? span?.[2],
        state: place.state,
        ...points.get(number),
      };
      const result = buildListing([record], { href: link.url, title: record.listingtitle, text: "" });
      if (!result.ok) continue;
      const { snippet: _snippet, leasehold: _leasehold, monument: _monument, rentedOut: _rentedOut,
        provisionPercent: _percent, provisionText: _text, ...listing } = result.listing;
      if (municipal) listing.provisionPercent = 0;
      if (/erbbaurecht|erbpacht/i.test(name ?? "")) listing.leasehold = true;
      listings.set(number, Object.assign(listing, terms));
    }
    return { ok: true, title, listings: [...listings.values()], skipped };
  }

  /** ImmoScout24's page for a deleted listing, or for a mistyped id. Read with the exposé address and no listing data. */
  function saysNotFound(doc) {
    return Array.from(doc.querySelectorAll?.(".status-message h3") ?? []).some(
      (heading) => cleanText(heading.textContent) === "Angebot nicht gefunden",
    );
  }

  /** A listing the portal says is gone: its identity from the address, for the report to the server. Nothing is saved. */
  function gone(detected, href) {
    return { ok: false, offline: true, reason: "The portal says this listing is no longer online.", ...detected, sourceUrl: href };
  }

  function extractListing(doc, href) {
    if (hostOf(href) === "baupilot.com") return loaded(extractBaupilot(doc, href));
    const detected = detect(href);
    if (!detected) return { ok: false, reason: notAListing(href) };
    const blob = scriptBlob(doc);
    const is24 = detected.source === "immobilienscout24";
    // A deactivated exposé still carries its price, area and rooms, so this comes before the listing is built.
    // The exact name: `isFraudReportingDeactivated` is a different variable.
    if (is24 && /(?:^|[{,\n])\s*"?isDeactivated"?\s*:\s*true\b/.test(blob)) return gone(detected, href);
    const records = [];
    const classified = immoweltClassified(doc);
    if (classified) records.push(immoweltRecord(classified));
    const explicit = is24Record(blob);
    if (Object.keys(explicit).length) records.push(explicit);
    const keyValues = assignedObject(blob, "keyValues");
    if (keyValues) records.push(keyValues);
    const fields = regexFields(blob);
    if (Object.keys(fields).length) records.push(fields);
    records.push(...jsonRecords(doc));
    const labeled = domRecord(doc);
    if (Object.keys(labeled).length) records.push(labeled);
    const details = classified ? immoweltDetails(classified) : dlPairs(doc);
    const images = classified ? immoweltImages(classified) : is24Images(blob);
    const result = loaded(buildListing(records, { href, title: pageTitle(doc), text: pageText(doc), details, images }));
    return !result.ok && is24 && saysNotFound(doc) ? gone(detected, href) : result;
  }

  function loaded(result) {
    if (!result.ok) return result;
    // A portal bot check answers the exposé URL before the page has loaded ("Gleich geht's weiter"). It parses as an
    // empty listing under the right id. Saving it would blank the stored title, area and rooms of a real exposé, so
    // treat "no listing data at all" as "not loaded yet". A real exposé always carries a price, an area or rooms;
    // one "auf Anfrage" still has an area. The rule is the data, not the wording, because the portal can reword it.
    const { priceEur, coldRentEur, livingAreaM2, plotAreaM2, rooms } = result.listing;
    if (priceEur == null && coldRentEur == null && livingAreaM2 == null && plotAreaM2 == null && rooms == null) {
      return { ok: false, reason: "The exposé has not loaded yet. Wait for the page, then try again." };
    }
    return result;
  }

  globalThis.duomoExtract = extractListing;
  globalThis.duomoExtractArea = extractBaupilotArea;
  globalThis.duomoBuildListing = buildListing;
  globalThis.duomoParseCoordinate = parseCoordinate;
  globalThis.duomoJoinStreet = joinStreet;
  globalThis.duomoFlagFromText = flagFromText;
})();
