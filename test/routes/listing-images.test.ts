import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { buildApp } from "../../src/app.js";
import { listingImages, listings } from "../../src/db/schema.js";
import { IMAGE_HOSTS } from "../../src/domain/types.js";

const headers = { authorization: "Bearer test-token" };
const MB = 1024 * 1024;
const FIVE_MB = new Uint8Array(5 * MB);

const photo = (name: string) => ({ url: `https://pictures.immobilienscout24.de/${name}.jpg`, caption: null, kind: "photo" });
const plan = (name: string) => ({ url: `https://mms.immowelt.de/${name}.png`, caption: "EG", kind: "floorplan" });

function payload(key: string, images?: unknown[]) {
  return {
    source: "immowelt",
    sourceUrl: `https://www.immowelt.de/expose/${key}`,
    externalId: key,
    title: key,
    priceEur: 300000,
    livingAreaM2: 90,
    listingKind: "sale",
    propertyType: "apartment",
    ...(images ? { images } : {}),
  };
}

const image = (body: string | Uint8Array<ArrayBuffer> = "jpeg-bytes", type = "image/jpeg", status = 200) =>
  new Response(body, { status, headers: { "content-type": type } });

const urlOf = (input: string | URL | Request) => (input instanceof Request ? input.url : String(input));

function stubFetch(answer: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => answer(urlOf(input), init ?? {}));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** A download that stays open until the test answers it, and gives up when the job is aborted. */
function stubHeldFetch() {
  const held: { url: string; answer: (response: Response) => void }[] = [];
  const fetchMock = stubFetch(
    (url, init) =>
      new Promise<Response>((resolve, reject) => {
        held.push({ url, answer: resolve });
        init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      }),
  );
  return { held, fetchMock };
}

type App = Awaited<ReturnType<typeof buildApp>>;
type DetailImage = { url: string; copyPath: string | null };

describe("listing image copies", () => {
  let app: App;

  beforeEach(async () => {
    process.env.INGEST_TOKEN = "test-token";
    app = await buildApp();
  });

  afterEach(async () => {
    await app.close();
    delete process.env.INGEST_TOKEN;
  });

  const save = (body: unknown, query = "") => app.inject({ method: "POST", url: `/listings${query}`, headers, payload: body as object });
  const get = (url: string) => app.inject({ method: "GET", url, headers });
  const rowsOf = (id: string) => app.db.select().from(listingImages).where(eq(listingImages.listingId, id)).all();
  const folderOf = (id: string) => path.join(process.env.IMAGE_DIR as string, id);
  const filesOf = (id: string) => (fs.existsSync(folderOf(id)) ? fs.readdirSync(folderOf(id)).sort() : []);

  async function saved(key: string, images?: unknown[]): Promise<string> {
    const response = await save(payload(key, images));
    await app.images.idle();
    return response.json().id as string;
  }

  it("stores both images, serves them, and does not request them again", async () => {
    const fetchMock = stubFetch((url) => (url.endsWith(".png") ? image("png-bytes", "image/png; charset=binary") : image()));
    const images = [photo("a"), plan("b")];
    const id = await saved("two", images);

    expect(rowsOf(id)).toHaveLength(2);
    expect(filesOf(id)).toEqual(rowsOf(id).map((row) => row.id).sort());

    const detail = (await get(`/listings/${id}`)).json();
    const [first, second] = detail.listing.images as DetailImage[];
    expect(first.url).toBe(images[0].url);
    expect(first.copyPath).toMatch(new RegExp(`^/listings/${id}/images/[0-9a-f-]{36}$`));
    expect(detail.coverCopyPath).toBe(first.copyPath);

    const copy = await get(second.copyPath as string);
    expect(copy.statusCode).toBe(200);
    expect(copy.body).toBe("png-bytes");
    expect(copy.headers["content-type"]).toBe("image/png");
    expect(copy.headers["x-content-type-options"]).toBe("nosniff");
    expect(copy.headers["cache-control"]).toBe("private, max-age=31536000, immutable");

    const row = ((await get("/listings")).json() as { id: string; coverCopyPath: string; listing: { images: unknown[] } }[]).find(
      (item) => item.id === id,
    );
    expect(row?.coverCopyPath).toBe(first.copyPath);
    expect(row?.listing.images).toEqual([]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    await saved("two", images);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("answers before the downloads finish, and 201 when every one fails", async () => {
    const { held } = stubHeldFetch();
    const response = await save(payload("slow", [photo("slow-1"), photo("slow-2")]));
    expect(response.statusCode).toBe(201);
    const id = response.json().id as string;
    expect(rowsOf(id)).toEqual([]);

    await vi.waitFor(() => expect(held).toHaveLength(1));
    held[0].answer(image("", "image/jpeg", 500));
    // One at a time: the second starts only after the first ended.
    await vi.waitFor(() => expect(held).toHaveLength(2));
    held[1].answer(image("", "image/jpeg", 500));
    await app.images.idle();
    expect(rowsOf(id)).toEqual([]);

    stubFetch(() => {
      throw new Error("offline");
    });
    const failed = await save(payload("offline", [photo("offline")]));
    expect(failed.statusCode).toBe(201);
  });

  it("requests only the image hosts, never a portal page, and follows no redirect", async () => {
    const fetchMock = stubFetch(
      () => new Response(null, { status: 302, headers: { location: "https://www.immowelt.de/expose/hosts" } }),
    );
    const id = await saved("hosts", [
      photo("h1"),
      plan("h2"),
      { url: "https://www.immowelt.de/expose/hosts" },
      { url: "https://evil.example/x.jpg" },
      { url: "http://mms.immowelt.de/x.jpg" },
      { url: "https://mms.immowelt.de:8443/x.jpg" },
      { url: "https://user@mms.immowelt.de/x.jpg" },
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [input, init] of fetchMock.mock.calls) {
      const url = new URL(urlOf(input));
      expect(IMAGE_HOSTS as readonly string[]).toContain(url.hostname);
      expect(url.pathname).not.toContain("expose");
      expect(init).toMatchObject({ redirect: "error", credentials: "omit" });
      expect(init?.headers).toBeUndefined();
    }
    expect(rowsOf(id)).toEqual([]);
    expect(filesOf(id)).toEqual([]);
  });

  it("checks a stored address again before requesting it", async () => {
    const id = await saved("tampered");
    const fetchMock = stubFetch(() => image());
    app.db
      .update(listings)
      .set({
        imagesJson: JSON.stringify([
          { url: "https://evil.example/x.jpg" },
          { url: "http://mms.immowelt.de/x.jpg" },
          { url: "https://mms.immowelt.de:8443/x.jpg" },
          { url: "not a url" },
        ]),
      })
      .where(eq(listings.id, id))
      .run();
    app.images.sync(id);
    await app.images.idle();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("stores nothing for a wrong type or an oversized body, whatever content-length says", async () => {
    const chunks = () => {
      let sent = 0;
      return new ReadableStream<Uint8Array>({
        pull(controller) {
          if (sent++ < 6) controller.enqueue(new Uint8Array(MB));
          else controller.close();
        },
      });
    };
    const warn = vi.spyOn(app.log, "warn");
    stubFetch((url) => {
      if (url.includes("html")) return image("<html>", "text/html");
      if (url.includes("svg")) return image("<svg/>", "image/svg+xml");
      const length: Record<string, string> = url.includes("lying") ? { "content-length": "10" } : {};
      return new Response(chunks(), { headers: { "content-type": "image/jpeg", ...length } });
    });
    const id = await saved("refused", [photo("html"), photo("svg"), photo("large"), photo("lying")]);

    expect(rowsOf(id)).toEqual([]);
    expect(filesOf(id)).toEqual([]);
    expect(warn.mock.calls.map(([fields]) => (fields as unknown as { reason: string }).reason)).toEqual([
      "content type not accepted",
      "content type not accepted",
      "image size limit",
      "image size limit",
    ]);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("immobilienscout24");
  });

  it("stops a listing at 60 MB", async () => {
    const fetchMock = stubFetch(() => image(FIVE_MB));
    const id = await saved("big", Array.from({ length: 14 }, (_, index) => photo(`big-${index}`)));
    expect(rowsOf(id)).toHaveLength(12);
    expect(filesOf(id)).toHaveLength(12);
    expect(fetchMock).toHaveBeenCalledTimes(12);
  });

  it.each([403, 429])("stops the job on %i and tries again on the next save", async (status) => {
    const images = [photo(`deny-${status}-1`), photo(`deny-${status}-2`)];
    const refused = stubFetch(() => image("", "image/jpeg", status));
    const id = await saved(`deny-${status}`, images);
    expect(refused).toHaveBeenCalledTimes(1);
    expect(rowsOf(id)).toEqual([]);

    stubFetch(() => image());
    await saved(`deny-${status}`, images);
    expect(rowsOf(id)).toHaveLength(2);
  });

  it("guards the image route and keeps one listing's images from another", async () => {
    stubFetch(() => image());
    const id = await saved("guarded", [photo("g1")]);
    const other = await saved("other", [photo("o1")]);
    const imageId = rowsOf(id)[0].id;
    const url = `/listings/${id}/images/${imageId}`;

    expect((await app.inject({ method: "GET", url })).statusCode).toBe(401);
    expect((await get(`/listings/${other}/images/${imageId}`)).statusCode).toBe(404);
    expect((await get(`/listings/${id}/images/nothing`)).statusCode).toBe(404);
    expect((await get(`/listings/${id}/images/..%2F..%2Fetc%2Fpasswd`)).statusCode).toBe(404);
    fs.rmSync(path.join(folderOf(id), imageId));
    expect((await get(url)).statusCode).toBe(404);

    await app.close();
    delete process.env.INGEST_TOKEN;
    app = await buildApp();
    expect((await app.inject({ method: "GET", url })).statusCode).toBe(503);
  });

  it("lets a gallery pass the default rate limit", async () => {
    stubFetch(() => image());
    const id = await saved("gallery", [photo("r1")]);
    const url = `/listings/${id}/images/${rowsOf(id)[0].id}`;
    let last = 0;
    for (let request = 0; request < 120; request += 1) last = (await get(url)).statusCode;
    expect(last).toBe(200);
  });

  it("removes the directory with the listing, also while a download is running", async () => {
    stubFetch(() => image());
    const id = await saved("deleted", [photo("d1")]);
    expect(filesOf(id)).toHaveLength(1);

    const { held, fetchMock } = stubHeldFetch();
    await save(payload("deleted", [photo("d1"), photo("d2"), photo("d3")]));
    await vi.waitFor(() => expect(held).toHaveLength(1));
    expect((await app.inject({ method: "DELETE", url: `/listings/${id}`, headers })).statusCode).toBe(200);
    held[0].answer(image());
    await app.images.idle();

    expect(fs.existsSync(folderOf(id))).toBe(false);
    expect(rowsOf(id)).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("drops a download that a second save made obsolete, and fetches the new list", async () => {
    const { held } = stubHeldFetch();
    const id = (await save(payload("replaced", [photo("old")]))).json().id as string;
    await vi.waitFor(() => expect(held).toHaveLength(1));
    await save(payload("replaced", [photo("new")]));
    held[0].answer(image("old"));
    await vi.waitFor(() => expect(held).toHaveLength(2));
    held[1].answer(image("new"));
    await app.images.idle();

    expect(held.map((request) => request.url)).toEqual([photo("old").url, photo("new").url]);
    expect(rowsOf(id).map((row) => row.url)).toEqual([photo("new").url]);
    expect(filesOf(id)).toEqual([rowsOf(id)[0].id]);
  });

  it("keeps copies unless another non-empty list replaces them", async () => {
    stubFetch(() => image());
    const id = await saved("kept", [photo("k1"), photo("k2")]);
    const before = filesOf(id);

    await saved("kept");
    await saved("kept", [{ url: "https://evil.example/x.jpg" }]);
    await saved("kept", []);
    expect(filesOf(id)).toEqual(before);
    expect(rowsOf(id)).toHaveLength(2);

    await saved("kept", [photo("k2")]);
    expect(rowsOf(id).map((row) => row.url)).toEqual([photo("k2").url]);
    expect(filesOf(id)).toEqual([rowsOf(id)[0].id]);
  });

  it("starts no download on an auto-update", async () => {
    const id = await saved("auto");
    const fetchMock = stubFetch(() => image());
    const response = await save({ ...payload("auto", [photo("u1")]), priceEur: 290000 }, "?updateOnly=1");
    expect(response.statusCode).toBe(200);
    await app.images.idle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(rowsOf(id)).toEqual([]);
  });

  it("keeps copies next to the database when IMAGE_DIR is empty", async () => {
    const before = { database: process.env.DATABASE_URL, images: process.env.IMAGE_DIR };
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vitest-default-"));
    await app.close();
    try {
      process.env.DATABASE_URL = `file:${path.join(dir, "app.db")}`;
      delete process.env.IMAGE_DIR;
      app = await buildApp();
      stubFetch(() => image());
      const id = await saved("default-dir", [photo("dd")]);
      expect(fs.readdirSync(path.join(dir, "images", id))).toEqual([rowsOf(id)[0].id]);
    } finally {
      await app.close();
      process.env.DATABASE_URL = before.database;
      process.env.IMAGE_DIR = before.images;
      fs.rmSync(dir, { recursive: true, force: true });
      app = await buildApp();
    }
  });

  it("ends a running download when the server closes", async () => {
    const { held } = stubHeldFetch();
    await save(payload("closing", [photo("c1")]));
    await vi.waitFor(() => expect(held).toHaveLength(1));
    const warn = vi.spyOn(app.log, "warn");
    await app.close();
    expect(warn).not.toHaveBeenCalled();
    app = await buildApp();
  });
});
