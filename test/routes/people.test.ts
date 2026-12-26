import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { people } from "../../src/db/schema.js";

const bearer = { authorization: "Bearer test-token" };
const PROXY = "10.0.0.5";

type App = Awaited<ReturnType<typeof buildApp>>;
let app: App;

beforeEach(async () => {
  process.env.INGEST_TOKEN = "test-token";
  process.env.TRUST_PROXY = "10.0.0.0/8";
  process.env.TRUSTED_AUTH_HEADER = "X-Authentik-Username";
  app = await buildApp();
  app.db.delete(people).run();
});

afterEach(async () => {
  await app.close();
  delete process.env.INGEST_TOKEN;
  delete process.env.TRUST_PROXY;
  delete process.env.TRUSTED_AUTH_HEADER;
});

const post = (payload: Record<string, unknown>) => app.inject({ method: "POST", url: "/people", headers: bearer, payload });
const patch = (id: string, payload: Record<string, unknown>) =>
  app.inject({ method: "PATCH", url: `/people/${id}`, headers: bearer, payload });
const list = async (headers: Record<string, string>, remoteAddress = "127.0.0.1") =>
  (await app.inject({ method: "GET", url: "/people", headers, remoteAddress })).json();

describe("/people", () => {
  it("answers 401 to a wrong token on every route, and X-Duomo-Person grants nothing", async () => {
    const ada = (await post({ name: "Ada" })).json();
    for (const [method, url] of [["GET", "/people"], ["POST", "/people"], ["PATCH", `/people/${ada.id}`], ["DELETE", `/people/${ada.id}`]] as const) {
      const wrong = await app.inject({ method, url, headers: { authorization: "Bearer nope" } });
      const named = await app.inject({ method, url, headers: { "x-duomo-person": ada.id } });
      // A trusted proxy peer that sends no identity header is the case where a device header could slip through.
      const proxied = await app.inject({ method, url, headers: { "x-duomo-person": ada.id }, remoteAddress: PROXY });
      expect([wrong.statusCode, named.statusCode, proxied.statusCode]).toEqual([401, 401, 401]);
    }
  });

  it("answers 503 without INGEST_TOKEN", async () => {
    await app.close();
    delete process.env.INGEST_TOKEN;
    app = await buildApp();
    expect((await app.inject({ method: "GET", url: "/people", headers: bearer })).statusCode).toBe(503);
  });

  it("creates, renames, unlinks and deletes", async () => {
    const created = await post({ name: "  Ada ", login: " ada " });
    expect(created.statusCode).toBe(201);
    const { id } = created.json();
    expect(created.json()).toEqual({ id, name: "Ada", login: "ada" });

    expect((await patch(id, { name: "Ada L." })).json()).toEqual({ id, name: "Ada L.", login: "ada" });
    expect((await patch(id, { login: null })).json()).toEqual({ id, name: "Ada L.", login: null });
    expect((await list(bearer)).people).toEqual([{ id, name: "Ada L.", login: null, notifications: false }]);

    const removed = await app.inject({ method: "DELETE", url: `/people/${id}`, headers: bearer });
    expect(removed.json()).toEqual({ deleted: true });
    expect((await list(bearer)).people).toEqual([]);
    expect((await patch(id, { name: "Ada" })).statusCode).toBe(404);
    expect((await app.inject({ method: "DELETE", url: `/people/${id}`, headers: bearer })).statusCode).toBe(404);
  });

  it("takes names of 1 to 40 characters", async () => {
    expect((await post({ name: "  " })).statusCode).toBe(400);
    expect((await post({ name: "x".repeat(41) })).statusCode).toBe(400);
    expect((await post({})).statusCode).toBe(400);
    expect((await post({ name: "x".repeat(40) })).statusCode).toBe(201);
    expect((await post({ name: "Bo", login: 7 })).statusCode).toBe(400);
  });

  it("answers 409 to a name that differs only in case, umlauts included, and to a taken login", async () => {
    await post({ name: "Änne", login: "anne" });
    const bo = (await post({ name: "Bo" })).json();
    expect((await post({ name: "änne" })).statusCode).toBe(409);
    expect((await post({ name: "Cy", login: "anne" })).statusCode).toBe(409);
    expect((await patch(bo.id, { name: "ÄNNE" })).statusCode).toBe(409);
    expect((await patch(bo.id, { login: "anne" })).statusCode).toBe(409);
    expect((await patch(bo.id, { name: "BO" })).statusCode).toBe(200);
  });
});

describe("who a request counts as", () => {
  let ada: { id: string };
  let bo: { id: string };

  beforeEach(async () => {
    ada = (await post({ name: "Ada", login: "ada" })).json();
    bo = (await post({ name: "Bo" })).json();
  });

  it("is the person the proxy's user name is linked to, whatever the device says", async () => {
    const body = await list({ "x-authentik-username": " ada ", "x-duomo-person": bo.id }, PROXY);
    expect(body.me).toEqual({ id: ada.id, basis: "login" });
    expect(body.proxyLogin).toBe("ada");
  });

  it("is the device's choice behind a proxy account nobody is linked to", async () => {
    const body = await list({ "x-authentik-username": "home", "x-duomo-person": bo.id }, PROXY);
    expect(body.me).toEqual({ id: bo.id, basis: "device" });
    expect(body.proxyLogin).toBe("home");
  });

  it("ignores an identity header beside a bearer token", async () => {
    const forged = { ...bearer, "x-authentik-username": "ada" };
    expect(await list(forged, PROXY)).toMatchObject({ me: null, proxyLogin: null });
    expect((await list({ ...forged, "x-duomo-person": bo.id }, PROXY)).me).toEqual({ id: bo.id, basis: "device" });
  });

  it("ignores an identity header from an untrusted peer", async () => {
    expect(await list({ ...bearer, "x-authentik-username": "ada" })).toMatchObject({ me: null, proxyLogin: null });
    const untrusted = await app.inject({ method: "GET", url: "/people", headers: { "x-authentik-username": "ada" } });
    expect(untrusted.statusCode).toBe(401);
  });

  it("is nobody for an unknown id", async () => {
    expect((await list({ ...bearer, "x-duomo-person": "nothing" })).me).toBeNull();
  });
});
