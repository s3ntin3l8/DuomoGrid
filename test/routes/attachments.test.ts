import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { attachments } from "../../src/db/schema.js";
import { assertSeparateFileDirs, userFileDirs } from "../../src/services/user-files.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

const headers = { authorization: "Bearer test-token" };
const MB = 1024 * 1024;
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const file = (start: number[] | string, size = 64) => {
  const data = Buffer.alloc(size, 7);
  Buffer.from(start as string).copy(data);
  return data;
};
const png = (size?: number) => file(PNG, size);

async function setup() {
  process.env.INGEST_TOKEN = "test-token";
  const app = await buildApp();
  const listing = async () => {
    const key = crypto.randomUUID();
    const payload = {
      source: "immowelt",
      title: "Flat with papers",
      priceEur: 300000,
      city: "Ingolstadt",
      externalId: key,
      sourceUrl: `https://www.immowelt.de/expose/${key}`,
    };
    const created = await app.inject({ method: "POST", url: "/listings", headers, payload });
    return { id: created.json().id as string, payload };
  };
  const { id, payload } = await listing();
  const upload = (body: Buffer | Readable, type = "image/png", name = "a.png", to = id, extra = {}) =>
    app.inject({
      method: "POST",
      url: `/listings/${to}/attachments?name=${encodeURIComponent(name)}`,
      headers: { ...headers, "content-type": type, ...extra },
      payload: body,
    });
  const folder = (of = id) => path.join(process.env.ATTACHMENT_DIR as string, of);
  const onDisk = (of = id) => (fs.existsSync(folder(of)) ? fs.readdirSync(folder(of)) : []);
  const detail = async () => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json();
  return { app, id, payload, listing, upload, folder, onDisk, detail };
}

describe("listing attachments", () => {
  clearIngestTokenAfterEach();

  it("stores and returns identical bytes, renames and deletes", async () => {
    const { app, id, upload, onDisk, detail } = await setup();
    for (const [type, data, disposition] of [
      ["image/png", png(200_000), "inline"],
      ["image/jpeg", file([0xff, 0xd8, 0xff]), "inline"],
      ["image/webp", file("RIFF\x10\x00\x00\x00WEBP"), "inline"],
      ["application/pdf", file("%PDF-1.7"), "attachment"],
    ] as const) {
      const created = await upload(data, type, "Exposé (1).bin");
      expect(created.statusCode).toBe(201);
      expect(created.json()).toMatchObject({ name: "Exposé (1).bin", mime: type, bytes: data.length });
      const url = `/listings/${id}/attachments/${created.json().id}`;
      const got = await app.inject({ method: "GET", url, headers });
      expect(got.statusCode).toBe(200);
      expect(got.rawPayload.equals(data)).toBe(true);
      expect(got.headers).toMatchObject({
        "content-type": type,
        "x-content-type-options": "nosniff",
        "cache-control": "private",
        "content-security-policy": "sandbox",
        "content-disposition": `${disposition}; filename="Expos_ (1).bin"; filename*=UTF-8''Expos%C3%A9%20%281%29.bin`,
      });
    }

    const first = (await detail()).attachments[0];
    expect(Object.keys(first).sort()).toEqual(["bytes", "createdAt", "id", "mime", "name"]);
    const rows = (await app.inject({ method: "GET", url: "/listings", headers })).json() as { id: string }[];
    expect(rows.find((row) => row.id === id)).toMatchObject({ attachments: null, attachmentCount: 4 });

    const url = `/listings/${id}/attachments/${first.id}`;
    const renamed = await app.inject({ method: "PATCH", url, headers, payload: { name: "Plan/\u0007.png" } });
    expect(renamed.json()).toMatchObject({ id: first.id, name: "Plan.png" });
    expect((await app.inject({ method: "PATCH", url, headers, payload: { name: "/" } })).statusCode).toBe(400);
    expect((await app.inject({ method: "DELETE", url, headers })).json()).toEqual({ deleted: true });
    expect((await app.inject({ method: "GET", url, headers })).statusCode).toBe(404);
    expect(onDisk()).toHaveLength(3);
    expect((await detail()).attachmentCount).toBe(3);
    await app.close();
  });

  it("refuses a wrong type, an empty body and a missing name, and leaves nothing behind", async () => {
    const { app, id, upload, folder } = await setup();
    const html = Buffer.from("<!doctype html><script>alert(1)</script>");
    expect((await upload(html)).statusCode).toBe(415);
    expect((await upload(Buffer.from("hi"))).statusCode).toBe(415);
    expect((await upload(png(), "application/pdf")).statusCode).toBe(415);
    expect((await upload(html, "text/html")).statusCode).toBe(415);
    expect((await upload(html, "text/plain")).statusCode).toBe(415);
    expect((await upload(Buffer.from("{}"), "application/json")).statusCode).toBe(415);
    expect((await upload(Buffer.alloc(0))).statusCode).toBe(400);
    const bare = await app.inject({ method: "POST", url: `/listings/${id}/attachments?name=a.png`, headers });
    expect(bare.statusCode).toBe(400);
    expect((await upload(png(), "image/png", "")).statusCode).toBe(400);
    expect(fs.existsSync(folder())).toBe(false);
    await app.close();
  });

  it("keeps the name out of the path and cuts it to 120 characters", async () => {
    const { app, upload, onDisk, detail } = await setup();
    const sneaky = await upload(png(), "image/png", "../../x.pdf");
    expect(sneaky.json().name).toBe("....x.pdf");
    expect(onDisk()).toEqual([sneaky.json().id]);
    const long = await upload(png(), "image/png", "\u{1F3E0}".repeat(130));
    expect(long.json().name).toBe("\u{1F3E0}".repeat(120));
    expect((await detail()).attachmentCount).toBe(2);
    await app.close();
  });

  it("answers 413 for an oversized body whatever content-length says", async () => {
    const { app, upload, folder, detail } = await setup();
    const big = png(25 * MB + 1);
    const lied = await upload(big, "image/png", "big.png", undefined, { "content-length": "10" });
    expect(lied.statusCode).toBe(413);
    const chunked = await upload(Readable.from([big.subarray(0, MB), big.subarray(MB)]));
    expect(chunked.statusCode).toBe(413);
    expect(fs.existsSync(folder())).toBe(false);
    expect((await detail()).attachments).toEqual([]);
    expect((await upload(png(25 * MB))).statusCode).toBe(201);
    await app.close();
  });

  it("caps a listing at 250 MB, also for two uploads at once", async () => {
    const { app, id, upload, onDisk, detail } = await setup();
    const earlier = { listingId: id, name: "old", mime: "image/png", createdAt: new Date().toISOString() };
    app.db.insert(attachments).values({ ...earlier, id: crypto.randomUUID(), bytes: 250 * MB - 100 }).run();

    const over = await upload(png(101));
    expect(over.statusCode).toBe(413);
    expect(over.json().error).toMatch(/250 MB/);
    expect(onDisk()).toEqual([]);

    // Both start while there is room for one of them.
    const both = await Promise.all([upload(png(60)), upload(png(60))]);
    expect(both.map((response) => response.statusCode).sort()).toEqual([201, 413]);
    expect(onDisk()).toHaveLength(1);
    expect((await upload(png(40))).statusCode).toBe(201);
    const total = (await detail()).attachments.reduce((sum: number, item: { bytes: number }) => sum + item.bytes, 0);
    expect(total).toBe(250 * MB);
    await app.close();
  });

  it("guards every route with 401 and 503", async () => {
    const { app, id, upload, onDisk } = await setup();
    const kept = (await upload(png())).json().id as string;
    const one = `/listings/${id}/attachments/${kept}`;
    const calls = [
      { method: "POST" as const, url: `/listings/${id}/attachments?name=a.png`, payload: png() },
      { method: "GET" as const, url: one },
      { method: "PATCH" as const, url: one, payload: { name: "b" } },
      { method: "DELETE" as const, url: one },
    ];
    for (const call of calls) {
      const type = call.method === "POST" ? { "content-type": "image/png" } : {};
      expect((await app.inject({ ...call, headers: type })).statusCode).toBe(401);
    }
    app.config.INGEST_TOKEN = "";
    for (const call of calls) {
      const type = call.method === "POST" ? { "content-type": "image/png" } : {};
      expect((await app.inject({ ...call, headers: { ...headers, ...type } })).statusCode).toBe(503);
    }
    expect(onDisk()).toEqual([kept]);
    await app.close();
  });

  it("answers 404 for an unknown listing or another listing's attachment", async () => {
    const { app, listing, upload, onDisk } = await setup();
    const kept = (await upload(png())).json().id as string;
    const other = (await listing()).id;
    const url = `/listings/${other}/attachments/${kept}`;
    expect((await app.inject({ method: "GET", url, headers })).statusCode).toBe(404);
    expect((await app.inject({ method: "PATCH", url, headers, payload: { name: "b" } })).statusCode).toBe(404);
    expect((await app.inject({ method: "DELETE", url, headers })).statusCode).toBe(404);
    expect((await upload(png(), "image/png", "a.png", crypto.randomUUID())).statusCode).toBe(404);
    expect(onDisk()).toEqual([kept]);
    await app.close();
  });

  it("survives a re-save with new portal images and goes with its listing", async () => {
    const { app, id, payload, upload, folder } = await setup();
    const kept = (await upload(png())).json().id as string;
    for (const name of ["one", "two"]) {
      const images = [{ url: `https://mms.immowelt.de/${name}.jpg`, kind: "photo" }];
      await app.inject({ method: "POST", url: "/listings", headers, payload: { ...payload, images } });
    }
    const got = await app.inject({ method: "GET", url: `/listings/${id}/attachments/${kept}`, headers });
    expect(got.statusCode).toBe(200);
    await app.images.idle();

    expect((await app.inject({ method: "DELETE", url: `/listings/${id}`, headers })).statusCode).toBe(200);
    expect(fs.existsSync(folder())).toBe(false);
    expect(app.db.select().from(attachments).where(eq(attachments.listingId, id)).all()).toEqual([]);
    await app.close();
  });

  it("leaves no file after an aborted upload", async () => {
    const { app, id, onDisk, detail } = await setup();
    await app.listen({ port: 0, host: "127.0.0.1" });
    const { port } = app.server.address() as { port: number };
    const request = http.request({
      port,
      host: "127.0.0.1",
      method: "POST",
      path: `/listings/${id}/attachments?name=a.png`,
      headers: { ...headers, "content-type": "image/png", "content-length": String(MB) },
    });
    request.on("error", () => {});
    request.write(png(1024));
    await vi.waitFor(() => expect(onDisk()).toHaveLength(1));
    request.destroy();
    await vi.waitFor(() => expect(onDisk()).toEqual([]));
    expect((await detail()).attachments).toEqual([]);
    await app.close();
  });

  it("removes leftover temporary files at startup", async () => {
    const { app, upload, folder, onDisk } = await setup();
    const kept = (await upload(png())).json().id as string;
    fs.writeFileSync(path.join(folder(), `${crypto.randomUUID()}.tmp`), "half");
    await app.close();
    const again = await buildApp();
    expect(onDisk()).toEqual([kept]);
    await again.close();
  });

  it("is a backed up directory of its own, apart from the image copies", () => {
    const config = { DATABASE_URL: "file:/srv/app.db", IMAGE_DIR: "", ATTACHMENT_DIR: "" };
    expect(userFileDirs(config)).toEqual(["/srv/images", "/srv/attachments"]);
    expect(() => assertSeparateFileDirs(config)).not.toThrow();
    for (const ATTACHMENT_DIR of ["/srv/images", "/srv/images/own", "/srv", "/other/images"]) {
      expect(() => assertSeparateFileDirs({ ...config, ATTACHMENT_DIR })).toThrow(/ATTACHMENT_DIR/);
    }
  });
});
