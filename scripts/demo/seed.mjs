// Saves the demo's listings through the server's own routes, so the demo shows exactly what a real save produces.
import { Buffer } from "node:buffer";
import { DEMO_ASSUMPTIONS, DEMO_LISTINGS } from "./listings.mjs";
import { DEMO_NOW, DEMO_NTFY_TOPIC, DEMO_PEOPLE, DEMO_PERSON_ID, DEMO_TOKEN } from "./setup.mjs";

const headers = { authorization: `Bearer ${DEMO_TOKEN}` };

async function call(app, method, url, payload) {
  const response = await app.inject({ method, url, headers, payload });
  if (response.statusCode >= 300) throw new Error(`Demo ${method} ${url} failed: ${response.statusCode} ${response.body}`);
  return response.json();
}

/** The visual check seeds the merge base with this file too, and an older server has no links. */
async function linkAsSame(app, id, of) {
  const response = await app.inject({ method: "PUT", url: `/listings/${id}/duplicate`, headers, payload: { of } });
  if (response.statusCode >= 300 && response.statusCode !== 404) throw new Error(`Demo link failed: ${response.statusCode} ${response.body}`);
}

/** A one-colour picture stands in for a viewing photo, and a stub for a document. */
const DEMO_FILES = [
  {
    name: "kitchen.png",
    type: "image/png",
    body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8+L/+PwAHEgL/EkeqlAAAAABJRU5ErkJggg==", "base64"),
  },
  { name: "declaration-of-division.pdf", type: "application/pdf", body: Buffer.from("%PDF-1.4\n%%EOF\n") },
];
const FILES_OF = "Detached house with garden";

async function addFiles(app, id) {
  for (const file of DEMO_FILES) {
    const url = `/listings/${id}/attachments?name=${encodeURIComponent(file.name)}`;
    const response = await app.inject({ method: "POST", url, headers: { ...headers, "content-type": file.type }, payload: file.body });
    if (response.statusCode !== 201) throw new Error(`Demo POST ${url} failed: ${response.statusCode} ${response.body}`);
  }
}

/** The visual check seeds the merge base with this file too, and an older server has no checklist. */
async function addChecklist(app, id, entries) {
  const url = `/listings/${id}/checklist`;
  if (entries.length === 0 || (await app.inject({ method: "GET", url, headers })).statusCode === 404) return;
  for (const { key, text, ...answer } of entries) {
    if (key) await call(app, "PUT", `${url}/${key}`, answer);
    else await call(app, "POST", url, { text, ...answer });
  }
}

/** The visual check seeds the merge base with this file too, and an older server takes no financing offers. */
async function addFinancingOffers(app, id, offers) {
  for (const payload of offers) {
    const response = await app.inject({ method: "POST", url: `/listings/${id}/financing-offers`, headers, payload });
    if (response.statusCode === 404) return;
    if (response.statusCode !== 201) throw new Error(`Demo POST financing offer failed: ${response.statusCode} ${response.body}`);
  }
}

/** A client's report that the portal no longer has it, dated by `DEMO_NOW`. The merge base may not take reports yet. */
async function reportOffline(app, { offlineAt, body }) {
  process.env.DEMO_NOW = offlineAt;
  const response = await app.inject({ method: "POST", url: "/listings/offline", headers, payload: body });
  if (response.statusCode !== 404 && response.statusCode >= 300) throw new Error(`Demo POST /listings/offline failed: ${response.statusCode} ${response.body}`);
}

/** Ids are random on a real server. Here a counter makes a second start produce the same ones. */
function useCountedIds() {
  const original = globalThis.crypto.randomUUID;
  let count = 0;
  globalThis.crypto.randomUUID = () => `00000000-0000-4000-8000-${String(++count).padStart(12, "0")}`;
  return () => {
    globalThis.crypto.randomUUID = original;
  };
}

/** The first one gets `DEMO_PERSON_ID`. The visual check's merge base may not know `/people` yet. */
async function seedPeople(app) {
  const ids = [];
  for (const name of DEMO_PEOPLE) {
    const response = await app.inject({ method: "POST", url: "/people", headers, payload: { name } });
    if (response.statusCode === 404) return ids;
    if (response.statusCode >= 300) throw new Error(`Demo POST /people failed: ${response.statusCode} ${response.body}`);
    ids.push(response.json().id);
  }
  return ids;
}

/** The visual check's merge base may not know ratings and comments yet. */
async function addOpinions(app, id, ids, { reactions = [], comments = [] }) {
  if (ids.length === 0) return;
  const say = async (method, url, person, payload) => {
    const response = await app.inject({ method, url, headers: { ...headers, "x-duomo-person": ids[person] }, payload });
    if (response.statusCode !== 404 && response.statusCode >= 300) throw new Error(`Demo ${method} ${url} failed: ${response.statusCode} ${response.body}`);
  };
  for (const [person, value] of reactions.entries()) await say("PUT", `/listings/${id}/reaction`, person, { value });
  for (const [person, body] of comments) await say("POST", `/listings/${id}/comments`, person, { body });
}

/**
 * Set in the database, because the server only makes random topics and the pictures must not change between runs.
 * Last, so the seed's own saves publish nothing. The visual check's merge base may not have the column yet.
 */
function seedNotifications(app) {
  const columns = app.db.$client.prepare("PRAGMA table_info(people)").all();
  if (!columns.some((column) => column.name === "ntfy_topic")) return;
  app.db.$client.prepare("UPDATE people SET ntfy_topic = ? WHERE id = ?").run(DEMO_NTFY_TOPIC, DEMO_PERSON_ID);
}

/**
 * Set in the database, because only an extraction by a language model marks units as read from the seller's text.
 * The visual check's merge base may not have the column yet.
 */
function seedUnits(app, id, units) {
  const columns = app.db.$client.prepare("PRAGMA table_info(listings)").all();
  if (!columns.some((column) => column.name === "units_json")) return;
  const list = { edited: false, units: units.map((unit) => ({ ...unit, origin: "text" })) };
  app.db.$client.prepare("UPDATE listings SET units_json = ? WHERE id = ?").run(JSON.stringify(list), id);
}

/**
 * Set in the database, because the demo answers no Breitbandatlas request: one invented answer for the demo house.
 * The visual check's merge base may not have the columns yet.
 */
function seedBroadband(app, id) {
  const columns = app.db.$client.prepare("PRAGMA table_info(listings)").all();
  if (!columns.some((column) => column.name === "broadband_json")) return;
  const shares = { fibre: "over50", 1000: "over75", 200: "over95", 100: "over95", 50: "over95" };
  app.db.$client
    .prepare("UPDATE listings SET broadband_json = ?, broadband_checked_at = ? WHERE id = ?")
    .run(JSON.stringify({ dataDate: "06.2026", shares }), DEMO_NOW, id);
}

/** Invented places around the demo's town. */
const DEMO_HOUSEHOLD_PLACES = [
  { name: "Alex's work", latitude: 48.3655, longitude: 10.8855 },
  { name: "Sam's work", latitude: 48.4302, longitude: 10.9012 },
];

/** The visual check's merge base may not know `/places` yet. */
async function seedPlaces(app) {
  const response = await app.inject({ method: "PUT", url: "/places", headers, payload: { places: DEMO_HOUSEHOLD_PLACES } });
  if (response.statusCode !== 404 && response.statusCode >= 300) throw new Error(`Demo PUT /places failed: ${response.statusCode} ${response.body}`);
}

/** An invented town with invented figures. No real Mietspiegel belongs in this repository. */
const DEMO_RENT_INDEX = {
  id: "musterstadt-demo",
  name: "Invented Mietspiegel of Musterstadt",
  state: "BY",
  // Augsburg is where the demo's rental is, so that its page shows the comparative rent.
  municipalities: ["Musterstadt", "Augsburg"],
  validFrom: "2025-01-01",
  validUntil: "2027-12-31",
  source: "Invented for the demo",
  area: { min: 25, max: 180 },
  base: [
    { areaFrom: 25, areaTo: 90, eurPerM2: 10.5 },
    { areaFrom: 90, areaTo: 180, eurPerM2: 9.4 },
  ],
  groups: [
    { key: "type", label: "Type of home", choose: "one", options: [{ key: "house", label: "House", percent: 5, propertyTypes: ["house"] }] },
    {
      key: "location",
      label: "Location",
      choose: "one",
      options: [
        { key: "good-location", label: "Good location", percent: 7 },
        { key: "simple-location", label: "Simple location", percent: -5 },
      ],
    },
    {
      key: "features",
      label: "Features",
      choose: "any",
      options: [
        { key: "fitted-kitchen", label: "Fitted kitchen", percent: 4 },
        { key: "lift", label: "Lift", percent: 3 },
      ],
    },
  ],
  spread: { lowPercent: -15, highPercent: 15 },
};

/** Invented conversations of the first person. `at` is in the days before `DEMO_NOW`. */
const DEMO_CONVERSATIONS = [
  {
    at: "2026-10-01T07:38:00.000Z",
    question: "What should we check in the garden of the house?",
    scope: "listing",
    about: ["Detached house with garden"],
    answer:
      "Look at these three things:\n\n- **Drainage:** whether water stands near the walls after rain.\n- **Boundaries:** which fence or hedge belongs to whom.\n- **Trees:** their age, and whether one may be felled.",
    hadProposals: true,
  },
  { at: "2026-09-30T17:05:00.000Z", question: "Which of my open listings fit under 1,650 € a month?", scope: "portfolio", about: [] },
  {
    at: "2026-09-26T10:12:00.000Z",
    question: "Which of these two is the better choice for two people who work at home?",
    scope: "compare",
    about: ["Bright three-room flat with balcony", "Detached house with garden"],
  },
  { at: "2026-09-12T18:40:00.000Z", question: "Is the price of the flat fair?", scope: "listing", about: ["Bright three-room flat with balcony"] },
  { at: "2026-08-20T06:55:00.000Z", question: "What does a buyer usually pay the notary?", scope: "portfolio", about: [] },
];

/**
 * Set in the database, because the server only saves a conversation after a language model answered. Fixed ids, so
 * nothing else's ids shift. The visual check's merge base may not have the tables yet.
 */
function seedConversations(app, listings) {
  const db = app.db.$client;
  if (db.prepare("PRAGMA table_info(ai_conversations)").all().length === 0) return;
  const conversation = db.prepare(
    "INSERT INTO ai_conversations (id, person_id, title, scope, listing_ids_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const message = db.prepare(
    "INSERT INTO ai_messages (conversation_id, position, role, content, tool_calls_json, had_proposals, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  for (const [index, { at, question, scope, about, answer = "That depends on figures the listings do not state.", hadProposals }] of DEMO_CONVERSATIONS.entries()) {
    // UUID-shaped, as `POST /ai/chat` asks of a conversation that is continued.
    const id = `10000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
    conversation.run(id, DEMO_PERSON_ID, question, scope, JSON.stringify(about.map((title) => listings.get(title))), at, at);
    message.run(id, 0, "user", question, "[]", 0, at);
    message.run(id, 1, "assistant", answer, "[]", hadProposals ? 1 : 0, at);
  }
}

/** Two named sets: the first matches the live assumptions, which are put back at the end. */
async function seedSets(app) {
  await call(app, "POST", "/assumptions/sets", { name: "Everyday" });
  await call(app, "PUT", "/assumptions", { ...DEMO_ASSUMPTIONS, interestPercent: 5.5 });
  await call(app, "POST", "/assumptions/sets", { name: "Cautious" });
  await call(app, "PUT", "/assumptions", DEMO_ASSUMPTIONS);
}

export async function seedDemo(app) {
  const restore = useCountedIds();
  try {
    const people = await seedPeople(app);
    await seedPlaces(app);
    await call(app, "PUT", `/rent-indexes/${DEMO_RENT_INDEX.id}`, DEMO_RENT_INDEX);
    await call(app, "PUT", "/assumptions", DEMO_ASSUMPTIONS);
    const ids = new Map();
    for (const listing of DEMO_LISTINGS) {
      let id = "";
      for (const { at, ...change } of listing.saves) {
        // The server reads DEMO_NOW on every call, so each save gets its own date.
        process.env.DEMO_NOW = at;
        id = (await call(app, "POST", "/listings", { ...listing.body, ...change })).id;
      }
      ids.set(listing.body.title, id);
      if (listing.units) seedUnits(app, id, listing.units);
      if (listing.offlineAt) await reportOffline(app, listing);
      if (listing.sameAs) await linkAsSame(app, id, ids.get(listing.sameAs));
      if (listing.body.title === FILES_OF) {
        await addFiles(app, id);
        // Looked up in the background, so the Location tab shows the places when it is first opened.
        await call(app, "GET", `/listings/${id}`);
      }
      await addOpinions(app, id, people, listing);
      for (const event of listing.events ?? []) await call(app, "POST", `/listings/${id}/events`, event);
      await addChecklist(app, id, listing.checklist ?? []);
      if (listing.valuation) await call(app, "PATCH", `/listings/${id}`, { valuation: listing.valuation });
      if (listing.renovationEur) await call(app, "PATCH", `/listings/${id}`, { renovationEur: listing.renovationEur });
      if (listing.plannedLivingAreaM2) await call(app, "PATCH", `/listings/${id}`, { plannedLivingAreaM2: listing.plannedLivingAreaM2 });
      if (listing.status) await call(app, "PATCH", `/listings/${id}`, { status: listing.status, notes: listing.notes, ...listing.offer });
    }
    // Last, so that their ids do not shift those of everything seeded before.
    await seedSets(app);
    // After everything that takes an id: an older server makes none for these.
    for (const listing of DEMO_LISTINGS) await addFinancingOffers(app, ids.get(listing.body.title), listing.financingOffers ?? []);
    seedNotifications(app);
    seedBroadband(app, ids.get(FILES_OF));
    if (people.length > 0) seedConversations(app, ids);
    // Open each listing once. The lists flag only cached flood and heritage answers, so without this a screen would
    // depend on which listings were opened before it.
    process.env.DEMO_NOW = DEMO_NOW;
    for (const id of ids.values()) await call(app, "GET", `/listings/${id}`);
  } finally {
    process.env.DEMO_NOW = DEMO_NOW;
    restore();
  }
}
