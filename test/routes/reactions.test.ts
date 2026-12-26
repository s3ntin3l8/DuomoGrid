import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { comments, listings, people, reactions } from "../../src/db/schema.js";

const bearer = { authorization: "Bearer test-token" };

type App = Awaited<ReturnType<typeof buildApp>>;
type Method = "GET" | "PUT" | "POST" | "PATCH" | "DELETE";
let app: App;
let ada: string;
let bea: string;

const call = (method: Method, url: string, who?: string, payload?: Record<string, unknown>) =>
  app.inject({ method, url, headers: { ...bearer, ...(who ? { "x-duomo-person": who } : {}) }, payload });

const addPerson = async (name: string): Promise<string> => (await call("POST", "/people", undefined, { name })).json().id;

const sale = {
  v: 1,
  source: "manual",
  sourceUrl: "https://example.invalid/expose/reactions-sale",
  title: "Sale",
  listingKind: "sale",
  priceEur: 400000,
  livingAreaM2: 90,
  rooms: 3,
  city: "Frankfurt",
  state: "HE",
};
const rental = { ...sale, sourceUrl: "https://example.invalid/expose/reactions-rent", title: "Rent", listingKind: "rent", priceEur: 1200 };

const save = async (body: Record<string, unknown>): Promise<string> => (await call("POST", "/listings", undefined, body)).json().id;
const detail = async (id: string) => (await call("GET", `/listings/${id}`)).json();
const row = async (id: string) =>
  (await call("GET", "/listings")).json().find((item: { id: string }) => item.id === id);
const rate = (id: string, who: string, value: unknown) => call("PUT", `/listings/${id}/reaction`, who, { value });
const comment = (id: string, who: string, body: unknown) => call("POST", `/listings/${id}/comments`, who, { body });
const ratings = (item: { reactions: { personId: string; value: string }[] }) =>
  Object.fromEntries(item.reactions.map((reaction) => [reaction.personId, reaction.value]));

function clear() {
  app.db.delete(reactions).run();
  app.db.delete(comments).run();
  app.db.delete(people).run();
}

beforeEach(async () => {
  process.env.INGEST_TOKEN = "test-token";
  app = await buildApp();
  clear();
  ada = await addPerson("Ada");
  bea = await addPerson("Bea");
});

afterEach(async () => {
  await app.close();
  delete process.env.INGEST_TOKEN;
});

describe("ratings", () => {
  it("keeps one per person, on the list and the detail", async () => {
    const id = await save(sale);
    expect((await rate(id, ada, "like")).statusCode).toBe(200);
    await rate(id, bea, "unsure");
    for (const item of [await row(id), await detail(id)]) {
      expect(ratings(item)).toEqual({ [ada]: "like", [bea]: "unsure" });
    }

    await rate(id, ada, "no");
    expect(ratings(await detail(id))).toEqual({ [ada]: "no", [bea]: "unsure" });

    expect((await rate(id, ada, null)).json()).toEqual({ reaction: null, opinionRevision: expect.any(Number) });
    expect(ratings(await row(id))).toEqual({ [bea]: "unsure" });
  });

  it("refuses another value, and ignores an author in the body", async () => {
    const id = await save(sale);
    expect((await rate(id, ada, "love")).statusCode).toBe(400);
    expect((await call("PUT", `/listings/${id}/reaction`, ada, {})).statusCode).toBe(400);
    await call("PUT", `/listings/${id}/reaction`, ada, { value: "like", personId: bea });
    await call("POST", `/listings/${id}/comments`, ada, { body: "Mine", personId: bea });
    const item = await detail(id);
    expect(ratings(item)).toEqual({ [ada]: "like" });
    expect(item.comments[0].personId).toBe(ada);
  });

  it("leave the analysis and the listing's updatedAt alone", async () => {
    const bought = await save(sale);
    const rented = await save(rental);
    const before = await detail(bought);
    await rate(bought, ada, "no");
    await comment(bought, ada, "Too loud");
    await rate(rented, ada, "like");
    const after = await detail(bought);
    expect(after.analysis).toEqual(before.analysis);
    expect(after.maxOffer).toEqual(before.maxOffer);
    expect(after.cohort).toEqual(before.cohort);
    expect(after.updatedAt).toBe(before.updatedAt);
    expect((await detail(rented)).analysis.score).toBeNull();
  });
});

describe("comments", () => {
  it("are listed oldest first on the detail and counted on the list", async () => {
    const id = await save(sale);
    const first = await comment(id, ada, "  One\ntwo  ");
    expect(first.statusCode).toBe(201);
    const { createdAt } = first.json();
    expect(first.json()).toEqual({ id: first.json().id, personId: ada, body: "One\ntwo", createdAt, updatedAt: createdAt, commentCount: 1, opinionRevision: expect.any(Number) });
    expect((await comment(id, bea, "Three")).json().commentCount).toBe(2);

    const item = await detail(id);
    expect(item.comments.map((entry: { body: string }) => entry.body)).toEqual(["One\ntwo", "Three"]);
    expect(item.commentCount).toBe(2);
    expect(await row(id)).toMatchObject({ comments: null, commentCount: 2, reactions: [] });
  });

  it("take 1 to 2000 characters", async () => {
    const id = await save(sale);
    expect((await comment(id, ada, "   ")).statusCode).toBe(400);
    expect((await comment(id, ada, 7)).statusCode).toBe(400);
    expect((await comment(id, ada, "x".repeat(2001))).statusCode).toBe(400);
    expect((await comment(id, ada, "🏠".repeat(2000))).statusCode).toBe(201);
  });

  it("are changed and removed by their author only", async () => {
    const id = await save(sale);
    const other = await save(rental);
    const { id: commentId } = (await comment(id, ada, "Mine")).json();
    const url = `/listings/${id}/comments/${commentId}`;

    expect((await call("PATCH", url, bea, { body: "Theirs" })).statusCode).toBe(403);
    expect((await call("DELETE", url, bea)).statusCode).toBe(403);
    expect((await detail(id)).comments).toMatchObject([{ body: "Mine", personId: ada }]);

    expect((await call("PATCH", url, ada, { body: "" })).statusCode).toBe(400);
    expect((await call("PATCH", url, ada, { body: " Edited " })).json()).toMatchObject({ id: commentId, body: "Edited" });
    expect((await detail(id)).comments).toMatchObject([{ body: "Edited" }]);

    expect((await call("DELETE", `/listings/${other}/comments/${commentId}`, ada)).statusCode).toBe(404);
    expect((await call("DELETE", url, ada)).json()).toEqual({ deleted: true, commentCount: 0, opinionRevision: expect.any(Number) });
    expect((await call("PATCH", url, ada, { body: "Gone" })).statusCode).toBe(404);
    expect((await detail(id)).comments).toEqual([]);
  });
});

const writes = (id: string) =>
  [
    ["PUT", `/listings/${id}/reaction`],
    ["POST", `/listings/${id}/comments`],
    ["PATCH", `/listings/${id}/comments/some`],
    ["DELETE", `/listings/${id}/comments/some`],
  ] as const;

describe("refusals", () => {
  it("is 400 without a current person", async () => {
    const id = await save(sale);
    for (const [method, url] of writes(id)) {
      for (const who of [undefined, "nobody"]) {
        const response = await call(method, url, who, { value: "like", body: "Hello", personId: ada });
        expect(response.statusCode).toBe(400);
        expect(response.json()).toEqual({ error: "Choose who is using this device first." });
      }
    }
    expect(await detail(id)).toMatchObject({ reactions: [], comments: [] });
  });

  it("is 404 for an unknown listing", async () => {
    for (const [method, url] of writes("missing")) {
      expect((await call(method, url, ada, { value: "like", body: "Hello" })).statusCode).toBe(404);
    }
  });

  it("is 401 with a wrong token", async () => {
    const id = await save(sale);
    for (const [method, url] of writes(id)) {
      const response = await app.inject({ method, url, headers: { authorization: "Bearer nope", "x-duomo-person": ada } });
      expect(response.statusCode).toBe(401);
    }
  });

  it("is 503 without INGEST_TOKEN", async () => {
    await app.close();
    delete process.env.INGEST_TOKEN;
    app = await buildApp();
    for (const [method, url] of writes("any")) {
      expect((await app.inject({ method, url, headers: bearer })).statusCode).toBe(503);
    }
  });
});

describe("saving and deleting", () => {
  async function opinions(): Promise<string> {
    const id = await save(sale);
    await rate(id, ada, "like");
    await rate(id, bea, "no");
    await comment(id, ada, "Ada's");
    await comment(id, bea, "Bea's");
    return id;
  }

  it("keeps them over a re-save", async () => {
    const id = await opinions();
    expect(await save({ ...sale, priceEur: 390000 })).toBe(id);
    const item = await detail(id);
    expect(ratings(item)).toEqual({ [ada]: "like", [bea]: "no" });
    expect(item.commentCount).toBe(2);
  });

  it("removes a listing's with the listing", async () => {
    const id = await opinions();
    expect((await call("DELETE", `/listings/${id}`)).statusCode).toBe(200);
    expect(app.db.select().from(reactions).all()).toEqual([]);
    expect(app.db.select().from(comments).all()).toEqual([]);
    expect(app.db.select().from(listings).all().map((item) => item.id)).not.toContain(id);
  });

  it("removes a person's with the person", async () => {
    const id = await opinions();
    expect((await call("DELETE", `/people/${ada}`)).statusCode).toBe(200);
    const item = await detail(id);
    expect(ratings(item)).toEqual({ [bea]: "no" });
    expect(item.comments).toMatchObject([{ personId: bea, body: "Bea's" }]);
    expect((await call("DELETE", `/people/${ada}`)).statusCode).toBe(404);
  });
});

describe("the revision", () => {
  it("is raised by every write of a rating or comment, and is on the answer, the list and the detail", async () => {
    const id = await save(sale);
    let last: number = (await detail(id)).opinionRevision;
    const raised = async (answer: { opinionRevision: number }) => {
      expect(answer.opinionRevision).toBeGreaterThan(last);
      last = answer.opinionRevision;
      expect((await row(id)).opinionRevision).toBe(last);
      expect((await detail(id)).opinionRevision).toBe(last);
    };
    await raised((await rate(id, ada, "like")).json());
    await raised((await rate(id, ada, null)).json());
    const posted = (await comment(id, ada, "Mine")).json();
    await raised(posted);
    const url = `/listings/${id}/comments/${posted.id}`;
    await raised((await call("PATCH", url, ada, { body: "Edited" })).json());
    await raised((await call("DELETE", url, ada)).json());
  });

  it("is raised by removing a person only when that removes something they said", async () => {
    const id = await save(sale);
    const revision = async (): Promise<number> => (await detail(id)).opinionRevision;
    await rate(id, ada, "like");
    await comment(id, bea, "Bea's");
    const said = await revision();
    await call("DELETE", `/people/${ada}`);
    expect(await revision()).toBeGreaterThan(said);
    await call("DELETE", `/people/${bea}`);
    const after = await revision();
    await call("DELETE", `/people/${await addPerson("Cy")}`);
    expect(await revision()).toBe(after);
  });

  it("is stored with the write or not at all", async () => {
    const id = await save(sale);
    await rate(id, ada, "like");
    const { id: commentId } = (await comment(id, ada, "Mine")).json();
    const url = `/listings/${id}/comments/${commentId}`;
    const before = await detail(id);

    app.db.run(sql`create trigger rejected before insert on settings begin select raise(abort, 'rejected'); end`);
    try {
      for (const response of [
        await rate(id, ada, "no"),
        await rate(id, ada, null),
        await comment(id, ada, "Another"),
        await call("PATCH", url, ada, { body: "Edited" }),
        await call("DELETE", url, ada),
        await call("DELETE", `/people/${ada}`),
      ]) {
        expect(response.statusCode).toBe(500);
      }
      const after = await detail(id);
      expect(after.reactions).toEqual(before.reactions);
      expect(after.comments).toEqual(before.comments);
      expect(after.opinionRevision).toBe(before.opinionRevision);
    } finally {
      app.db.run(sql`drop trigger rejected`);
    }
  });
});
