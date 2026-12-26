import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { comments, listings, observations, people, reactions } from "../../src/db/schema.js";

const bearer = { authorization: "Bearer test-token" };
const NTFY = "https://ntfy.example.test";
const TOKEN = "ntfy-secret-token"; // pragma: allowlist secret
const DESK = "https://desk.example.test";

type App = Awaited<ReturnType<typeof buildApp>>;
type Sent = { url: string; init: RequestInit; body: { topic: string; title: string; message: string; click?: string } };

let app: App;
let sent: Sent[];
let logs: string[];
let anna: string;
let ben: string;
let topics: Record<string, string>;

/** Records each publish and answers with `answer`. */
function stubNtfy(answer: (init: RequestInit) => Promise<Response> = async () => new Response("{}")) {
  sent = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ url, init, body: JSON.parse(init.body as string) });
      return answer(init);
    }),
  );
}

async function start(env: Record<string, string> = {}) {
  Object.assign(process.env, { INGEST_TOKEN: "test-token", NTFY_URL: NTFY, NTFY_TOKEN: TOKEN, PUBLIC_URL: DESK, ...env });
  logs = [];
  app = await buildApp({ logStream: { write: (line) => logs.push(line) } });
}

async function person(name: string) {
  const { id } = (await app.inject({ method: "POST", url: "/people", headers: bearer, payload: { name } })).json();
  await app.inject({ method: "PATCH", url: `/people/${id}`, headers: bearer, payload: { notifications: true } });
  return id as string;
}

const as = (id: string) => ({ ...bearer, "x-duomo-person": id });

beforeEach(async () => {
  await start();
  for (const table of [reactions, comments, observations, listings, people]) app.db.delete(table).run();
  anna = await person("Anna");
  ben = await person("Ben");
  const rows = app.db.select().from(people).all();
  topics = Object.fromEntries(rows.map((row) => [row.id, row.ntfyTopic as string]));
  stubNtfy();
});

afterEach(async () => {
  vi.useRealTimers();
  await app.close();
  for (const name of ["INGEST_TOKEN", "NTFY_URL", "NTFY_TOKEN", "PUBLIC_URL"]) process.env[name] = "";
});

const listing = (priceEur: number | null, extra: Record<string, unknown> = {}) => ({
  source: "immoscout24",
  externalId: "1",
  sourceUrl: "https://www.immobilienscout24.de/expose/1",
  title: "Sunny flat",
  offer: "buy",
  propertyType: "apartment",
  livingAreaM2: 80,
  priceEur,
  ...extra,
});

const save = (payload: Record<string, unknown>, headers: Record<string, string> = bearer, query = "") =>
  app.inject({ method: "POST", url: `/listings${query}`, headers, payload });

const rate = (id: string, who: string, value: string | null) =>
  app.inject({ method: "PUT", url: `/listings/${id}/reaction`, headers: as(who), payload: { value } });

/** The publishes are not awaited by the route, so let them settle. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

const received = () => sent.map(({ body }) => [body.topic, body.title, body.message]);

async function savedId() {
  const id = (await save(listing(100_000))).json().id as string;
  await settle();
  sent.length = 0;
  return id;
}

describe("notifications", () => {
  it("tells everybody about a new home saved without a person, with the token and the desk's address", async () => {
    expect((await save(listing(100_000))).statusCode).toBe(201);
    await settle();
    expect(received()).toEqual([
      [topics[anna], "New home saved", "Sunny flat"],
      [topics[ben], "New home saved", "Sunny flat"],
    ]);
    expect(sent[0].url).toBe(NTFY);
    expect(sent[0].body.click).toBe(DESK);
    expect(sent[0].init.redirect).toBe("error");
    expect(sent[0].init.headers).toMatchObject({ authorization: `Bearer ${TOKEN}` });
  });

  it("sends no tap target and no authorization without PUBLIC_URL and NTFY_TOKEN", async () => {
    await app.close();
    await start({ PUBLIC_URL: "", NTFY_TOKEN: "" });
    stubNtfy();
    await save(listing(100_000), as(anna));
    await settle();
    expect(sent).toHaveLength(1);
    expect(sent[0].body).not.toHaveProperty("click");
    expect(sent[0].init.headers).not.toHaveProperty("authorization");
  });

  it("does not tell the person who saved, and says nothing for a re-save", async () => {
    await save(listing(100_000), as(anna));
    await save(listing(100_000), as(anna));
    await settle();
    expect(received()).toEqual([[topics[ben], "New home saved", "Sunny flat"]]);
  });

  it.each([["manual", ""], ["updateOnly", "?updateOnly=1"]])("announces a price cut of 1 percent on a %s save", async (_name, query) => {
    await savedId();
    await save(listing(99_000), as(ben), query);
    await settle();
    expect(received()).toEqual([[topics[anna], "Price down", "Sunny flat: 100000 EUR → 99000 EUR"]]);
  });

  it("says nothing for a smaller cut, a rise, or a change from or to an unknown price", async () => {
    await savedId();
    await save(listing(99_001));
    await save(listing(120_000));
    await save(listing(null, { priceOnRequest: true }));
    await save(listing(50_000));
    await settle();
    expect(received()).toEqual([]);
  });

  it("sends only the last rating of a minute to the others", async () => {
    const id = await savedId();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await rate(id, anna, "like");
    await vi.advanceTimersByTimeAsync(59_000);
    await rate(id, anna, "no");
    await rate(id, anna, "no");
    await vi.advanceTimersByTimeAsync(59_000);
    expect(received()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(received()).toEqual([[topics[ben], "New rating", "Anna does not like Sunny flat"]]);
  });

  it.each([["like", "likes"], ["unsure", "is unsure about"]])("words a %s rating", async (value, words) => {
    const id = await savedId();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await rate(id, ben, value);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(received()).toEqual([[topics[anna], "New rating", `Ben ${words} Sunny flat`]]);
  });

  it("says nothing for a cleared rating or one whose listing was removed", async () => {
    const id = await savedId();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await rate(id, anna, "like");
    await rate(id, anna, null);
    await rate(id, ben, "like");
    await app.inject({ method: "DELETE", url: `/listings/${id}`, headers: bearer });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(received()).toEqual([]);
  });

  it("sends the first 100 characters of a new comment, and nothing for an edit", async () => {
    const id = await savedId();
    const body = "😀".repeat(101);
    const created = await app.inject({ method: "POST", url: `/listings/${id}/comments`, headers: as(anna), payload: { body } });
    await app.inject({ method: "PATCH", url: `/listings/${id}/comments/${created.json().id}`, headers: as(anna), payload: { body: "changed" } });
    await settle();
    expect(received()).toEqual([[topics[ben], "Anna commented on Sunny flat", "😀".repeat(100)]]);
  });

  it.each([
    ["rejects", async () => Promise.reject(new Error(`${TOKEN} leaked`))],
    ["answers an error", async () => new Response("no", { status: 403 })],
    ["hangs", (init: RequestInit) => new Promise<Response>((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))))],
  ])("leaves the answer alone when ntfy %s, tries twice and logs no secret", async (_name, answer) => {
    stubNtfy(answer);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const response = await save(listing(100_000), as(anna));
    expect(response.statusCode).toBe(201);
    expect(response.json().listing.title).toBe("Sunny flat");
    await vi.advanceTimersByTimeAsync(10_000);
    await settle();
    expect(sent).toHaveLength(2);
    const log = logs.join("");
    expect(log).toContain("Notification could not be sent");
    expect(log).not.toContain(topics[ben]);
    expect(log).not.toContain(TOKEN);
  });

  it("aborts requests and drops waiting ratings when the app closes", async () => {
    const id = await savedId();
    stubNtfy((init) => new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted")))));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await rate(id, anna, "like");
    await app.inject({ method: "POST", url: `/listings/${id}/comments`, headers: as(anna), payload: { body: "hi" } });
    await app.close();
    expect(sent).toHaveLength(1);
    expect(sent[0].init.signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toHaveLength(1);
  });

  it("makes no request without NTFY_URL", async () => {
    await app.close();
    await start({ NTFY_URL: "" });
    stubNtfy();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const id = (await save(listing(100_000))).json().id as string;
    await save(listing(90_000));
    await rate(id, anna, "like");
    await app.inject({ method: "POST", url: `/listings/${id}/comments`, headers: as(anna), payload: { body: "hi" } });
    const test = await app.inject({ method: "POST", url: "/people/me/notify-test", headers: as(anna) });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(test.statusCode).toBe(409);
    expect(sent).toEqual([]);
  });

  it.each(["ntfy.sh", "ftp://ntfy.example.test", "https://user:pw@ntfy.example.test", "https://ntfy.example.test/?a=1"])( // pragma: allowlist secret
    "refuses to start with NTFY_URL %s",
    async (url) => {
      await app.close();
      await expect(start({ NTFY_URL: url })).rejects.toThrow("Invalid NTFY_URL");
      await start();
    },
  );
});

describe("notification settings", () => {
  const list = async (who: string) => (await app.inject({ method: "GET", url: "/people", headers: as(who) })).json().people;
  const patch = (id: string, notifications: unknown) =>
    app.inject({ method: "PATCH", url: `/people/${id}`, headers: bearer, payload: { notifications } });

  it("tells each person only their own topic, random and kept while on", async () => {
    expect(topics[anna]).toMatch(/^duomo-[A-Za-z0-9_-]{22}$/);
    expect(topics[anna]).not.toBe(topics[ben]);
    await patch(anna, true);
    expect(await list(anna)).toEqual([
      { id: anna, name: "Anna", login: null, notifications: true, ntfyTopic: topics[anna], ntfyUrl: NTFY },
      { id: ben, name: "Ben", login: null, notifications: true },
    ]);
  });

  it("turns off, and refuses anything but true or false", async () => {
    expect((await patch(anna, "yes")).statusCode).toBe(400);
    const off = await patch(anna, false);
    expect(off.body).not.toContain("duomo-");
    expect((await list(anna))[0]).toMatchObject({ notifications: false, ntfyTopic: null });
  });

  it("makes a new topic when turned off and on again", async () => {
    await patch(anna, false);
    await patch(anna, true);
    const [me] = await list(anna);
    expect(me.ntfyTopic).toMatch(/^duomo-[A-Za-z0-9_-]{22}$/);
    expect(me.ntfyTopic).not.toBe(topics[anna]);
  });

  it("sends a test to the current person only", async () => {
    const test = (headers: Record<string, string>) => app.inject({ method: "POST", url: "/people/me/notify-test", headers });
    expect((await test(bearer)).statusCode).toBe(400);
    expect((await test({ "x-duomo-person": anna })).statusCode).toBe(401);
    expect((await test(as(anna))).statusCode).toBe(202);
    await settle();
    expect(received()).toEqual([[topics[anna], "DuomoGrid", "Notifications work."]]);
    await patch(anna, false);
    expect((await test(as(anna))).statusCode).toBe(409);
  });
});
