// The demo's guard rails: its own throwaway database, a closed environment, no outgoing requests.
/* global Response, URLSearchParams */
import path from "node:path";

/** Only the demo script knows this token. It is not a default anywhere in the server. */
export const DEMO_TOKEN = "demo-token";

/** The demo's household. */
export const DEMO_PEOPLE = ["Alex", "Sam"];

/** The id the first person gets from the seed's counted ids. */
export const DEMO_PERSON_ID = "00000000-0000-4000-8000-000000000001";

/** Not a real host. `blockOutgoingRequests` answers it itself with invented places. */
export const DEMO_OVERPASS_URL = "http://overpass.demo.invalid/api/interpreter";

/** Not a real host: nothing is delivered, the demo's blocked `fetch` fails every publish. */
export const DEMO_NTFY_URL = "https://ntfy.demo.invalid";

/** Invented, and fixed so the settings look the same on every run. */
export const DEMO_NTFY_TOPIC = "duomo-demo-topic-not-a-real-one";

/** Not a real host either: `blockOutgoingRequests` answers it with invented travel times. */
export const DEMO_ORS_URL = "http://openrouteservice.demo.invalid";

/** Invented seconds per degree of straight line, so a farther place takes longer and walking longest. */
const DEMO_PACE = { "driving-car": 9_000, "cycling-regular": 26_000, "foot-walking": 90_000 };

function demoTravelTimes(url, body) {
  const pace = DEMO_PACE[url.slice(url.lastIndexOf("/") + 1)];
  const [origin, ...places] = JSON.parse(body).locations;
  const seconds = places.map(([longitude, latitude]) => Math.round(120 + pace * Math.hypot(longitude - origin[0], latitude - origin[1])));
  return new Response(JSON.stringify({ durations: [seconds] }), { headers: { "content-type": "application/json" } });
}

/** The flood map's address begins with this. The demo answers it itself: one invented zone for every point. */
const DEMO_FLOOD_URL = "https://geoportal.bafg.de/";

function demoFlood() {
  const zone = '<FIELDS LikelihoodOfOccurrence="medium" NaturalHazardCategory="flood" SpecificHazardType="fluvial"></FIELDS>';
  return new Response(`<FeatureInfoResponse xmlns="http://www.esri.com/wms">${zone}</FeatureInfoResponse>`, { headers: { "content-type": "text/xml" } });
}

/** The heritage map's address begins with this. The demo answers it itself: one invented building and group. */
const DEMO_HERITAGE_URL = "https://geoservices.bayern.de/";

function demoHeritage() {
  const body = [
    "GetFeatureInfo results:",
    "",
    "Layer 'einzeldenkmalO'",
    "  Feature 1:",
    "    aktennummer = 'D-0-00-000-1'",
    "    tradobjbez = 'Demo House'",
    "    adresse = 'Demo Square 1'",
    "",
    "Layer 'bauensembleO'",
    "  Feature 2:",
    "    aktennummer = 'E-0-00-000-1'",
    "    bezeichnung = 'Demo Old Town'",
  ].join("\n");
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
}

/** Category tags, and each place's offset from the listing's point in degrees. All names are invented. */
const DEMO_PLACES = [
  [{ shop: "supermarket", name: "Demo Market" }, 0.0031],
  [{ shop: "supermarket", name: "Corner Grocer" }, 0.0094],
  [{ shop: "bakery", name: "Demo Bakery" }, 0.0022],
  [{ amenity: "school", name: "Demo School" }, 0.0058],
  [{ amenity: "kindergarten", name: "Demo Kindergarten" }, 0.0041],
  [{ amenity: "doctors", name: "Demo Practice" }, 0.0067],
  [{ leisure: "playground" }, 0.0018],
  [{ highway: "bus_stop", name: "Demo Square" }, 0.0012],
  [{ highway: "bus_stop", name: "Demo Lane" }, 0.0047],
  [{ railway: "station", name: "Demo Station" }, 0.031],
];

function demoPlaces(body) {
  const point = /around:\d+,(-?[\d.]+),(-?[\d.]+)/.exec(new URLSearchParams(body).get("data") ?? "");
  if (!point) throw new Error("The demo's Overpass stub got a query without a point.");
  const elements = DEMO_PLACES.map(([tags, offset], id) => ({ type: "node", id, tags, lat: Number(point[1]) + offset, lon: Number(point[2]) }));
  return new Response(JSON.stringify({ elements }), { headers: { "content-type": "application/json" } });
}

/** The demo's "today". `visual/scenes.json` fixes the browser clock to the same instant. */
export const DEMO_NOW = "2026-10-01T09:00:00.000Z";

/**
 * The demo only ever opens the SQLite file it made in its own temp folder. A shell-exported `DATABASE_URL` that points
 * anywhere else is refused, not silently replaced; one in a copied `.env` never applies, because `demoEnv` has already
 * set the variable.
 */
export function demoDatabaseUrl(requested, dir) {
  const own = `file:${path.join(dir, "demo.db")}`;
  if (requested && requested !== own) {
    throw new Error(`The demo uses its own temporary database and refuses DATABASE_URL=${requested}. Unset it.`);
  }
  return own;
}

/**
 * Every setting the server reads, so that a developer's `.env` or shell changes nothing: `.env` never overrides a
 * variable that is already set, even an empty one.
 */
export function demoEnv(dir) {
  return {
    NODE_ENV: "development",
    LOG_LEVEL: "warn",
    DATABASE_URL: demoDatabaseUrl(undefined, dir),
    IMAGE_DIR: path.join(dir, "images"),
    ATTACHMENT_DIR: path.join(dir, "attachments"),
    // No backup: the demo writes nothing outside its temp folder.
    BACKUP_DIR: "",
    BACKUP_KEEP: "14",
    DB_ENCRYPTION_KEY: "",
    CORS_ORIGIN: "",
    // A visual check loads the desk many times from one address.
    RATE_LIMIT_MAX: "100000",
    RATE_LIMIT_WINDOW: "1 minute",
    INGEST_TOKEN: DEMO_TOKEN,
    TRUSTED_AUTH_HEADER: "",
    TRUST_PROXY: "",
    AI_PROVIDER: "none",
    AI_BASE_URL: "",
    AI_API_KEY: "",
    AI_MODEL: "",
    DESTATIS_API_TOKEN: "",
    DESTATIS_API_USER: "",
    DESTATIS_API_PASSWORD: "",
    OVERPASS_URL: DEMO_OVERPASS_URL,
    FLOOD_LOOKUP: "on",
    HERITAGE_LOOKUP: "on",
    // On, so the demo house shows its seeded answer. Any other listing's lookup is blocked and shows as failed.
    BROADBAND_LOOKUP: "on",
    // Not a key: the demo answers its own stub host.
    ORS_API_KEY: "demo-key", // pragma: allowlist secret
    ORS_URL: DEMO_ORS_URL,
    NTFY_URL: DEMO_NTFY_URL,
    NTFY_TOKEN: "",
    PUBLIC_URL: "",
    DEMO_NOW,
  };
}

/**
 * Every outgoing lookup (market data, land values, AI, image downloads) goes through `fetch`. In the demo it always
 * fails, which the server treats as "not readable". The exceptions never leave the process: the invented places,
 * travel times, flood zone and heritage.
 * The Breitbandatlas is not answered: the seed writes the demo house's answer itself.
 */
export function blockOutgoingRequests() {
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : (input.url ?? String(input));
    if (url === DEMO_OVERPASS_URL) return demoPlaces(init.body);
    if (url.startsWith(DEMO_FLOOD_URL)) return demoFlood();
    if (url.startsWith(DEMO_HERITAGE_URL)) return demoHeritage();
    if (url.startsWith(`${DEMO_ORS_URL}/`)) return demoTravelTimes(url, init.body);
    throw new Error(`The demo makes no outgoing requests (${new URL(url).host}).`);
  };
}
