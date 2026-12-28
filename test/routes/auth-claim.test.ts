import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";

const TOKEN = "test-token";
const bearer = { authorization: `Bearer ${TOKEN}` };

type App = Awaited<ReturnType<typeof buildApp>>;
let app: App | undefined;

afterEach(async () => {
  vi.useRealTimers();
  await app?.close();
  app = undefined;
  delete process.env.INGEST_TOKEN;
  delete process.env.TRUST_PROXY;
  delete process.env.TRUSTED_AUTH_HEADER;
});

async function start(logStream?: { write(line: string): void }): Promise<App> {
  process.env.INGEST_TOKEN = TOKEN;
  app = await buildApp({ logStream });
  return app;
}

const create = (server: App) => server.inject({ method: "POST", url: "/auth/pair-code", headers: bearer });
const newCode = async (server: App) => (await create(server)).json<{ code: string }>().code;
const claim = (server: App, code: string, remoteAddress?: string) =>
  server.inject({ method: "POST", url: "/auth/claim", payload: { code }, remoteAddress });

describe("POST /auth/pair-code", () => {
  it("needs the token", async () => {
    const server = await start();
    const missing = await server.inject({ method: "POST", url: "/auth/pair-code" });
    const bogus = await server.inject({ method: "POST", url: "/auth/pair-code", headers: { authorization: "Bearer nope" } });
    expect([missing.statusCode, bogus.statusCode]).toEqual([401, 401]);
  });

  it("is closed while no token is configured", async () => {
    delete process.env.INGEST_TOKEN;
    app = await buildApp();
    expect((await app.inject({ method: "POST", url: "/auth/pair-code" })).statusCode).toBe(503);
  });

  it("makes a code of 32 random bytes that lasts five minutes", async () => {
    const server = await start();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-01T09:00:00.000Z"));
    const response = await create(server);
    expect(response.statusCode).toBe(200);
    const body = response.json<{ code: string; expiresAt: string }>();
    expect(Object.keys(body).sort()).toEqual(["code", "expiresAt"]);
    expect(Buffer.from(body.code, "base64url")).toHaveLength(32);
    expect(body.expiresAt).toBe("2026-10-01T09:05:00.000Z");
  });
});

describe("POST /auth/claim", () => {
  it("gives the token once, without a guard", async () => {
    const server = await start();
    const code = await newCode(server);
    const first = await claim(server, code);
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ ingestToken: TOKEN });
    expect((await claim(server, code)).statusCode).toBe(404);
  });

  it("gives the token to one of several claims that arrive together", async () => {
    const server = await start();
    const code = await newCode(server);
    const answers = await Promise.all(Array.from({ length: 5 }, () => claim(server, code)));
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 404, 404, 404, 404]);
  });

  it("keeps the code through a wrong guess", async () => {
    const server = await start();
    const code = await newCode(server);
    expect((await claim(server, "not-the-code")).statusCode).toBe(404);
    expect((await claim(server, code)).statusCode).toBe(200);
  });

  it("works until five minutes have passed and not after", async () => {
    const server = await start();
    vi.useFakeTimers({ toFake: ["Date"] });
    const early = await newCode(server);
    vi.setSystemTime(Date.now() + 5 * 60 * 1000 - 1000);
    expect((await claim(server, early)).statusCode).toBe(200);
    const late = await newCode(server);
    vi.setSystemTime(Date.now() + 5 * 60 * 1000);
    expect((await claim(server, late)).statusCode).toBe(404);
  });

  it("ends the old code with a new one", async () => {
    const server = await start();
    const old = await newCode(server);
    const fresh = await newCode(server);
    expect((await claim(server, old)).statusCode).toBe(404);
    expect((await claim(server, fresh)).statusCode).toBe(200);
  });

  it("refuses everything it refuses in the same way", async () => {
    const server = await start();
    const used = await newCode(server);
    await claim(server, used);
    const post = (payload: string, type = "application/json") =>
      server.inject({ method: "POST", url: "/auth/claim", payload, headers: { "content-type": type } });
    const answers = [
      await claim(server, used),
      await claim(server, "unknown"),
      await post("{not json"),
      await post("null"),
      await post('{"code":7}'),
      await post('{"__proto__":{"code":"x"}}'),
      await post("code=x", "application/x-www-form-urlencoded"),
      await post(JSON.stringify({ code: "x".repeat(5000) })),
      await server.inject({ method: "POST", url: "/auth/claim" }),
    ];
    expect(answers.map((answer) => answer.statusCode)).toEqual(answers.map(() => 404));
    expect(new Set(answers.map((answer) => answer.body)).size).toBe(1);
  });

  it("refuses the eleventh claim in a minute from one address, and only from that one", async () => {
    const server = await start();
    for (let attempt = 0; attempt < 10; attempt++) expect((await claim(server, "guess", "10.1.1.1")).statusCode).toBe(404);
    const code = await newCode(server);
    expect((await claim(server, code, "10.1.1.1")).statusCode).toBe(429);
    expect((await claim(server, code, "10.1.1.2")).statusCode).toBe(200);
  });

  it("answers 409 and 404 behind a sign-in proxy", async () => {
    process.env.TRUST_PROXY = "10.0.0.0/8";
    process.env.TRUSTED_AUTH_HEADER = "X-Authentik-Username";
    const server = await start();
    const created = await create(server);
    expect(created.statusCode).toBe(409);
    const claimed = await claim(server, "anything");
    expect(claimed.statusCode).toBe(404);
    expect(claimed.json()).toEqual({ error: "No such pairing code." });
  });

  it("writes neither the code nor the token to the log", async () => {
    const lines: string[] = [];
    const server = await start({ write: (line) => void lines.push(line) });
    const code = await newCode(server);
    await claim(server, code);
    await claim(server, code);
    await server.inject({ method: "POST", url: "/auth/claim", payload: `{"code":"${code}`, headers: { "content-type": "application/json" } });
    const log = lines.join("");
    expect(log).toContain("/auth/claim");
    expect(log).not.toContain(code);
    expect(log).not.toContain(TOKEN);
  });
});
