import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DEMO_LISTINGS } from "../../scripts/demo/listings.mjs";
import { parseIngest } from "../../src/domain/ingest.js";
import { blockOutgoingRequests, DEMO_ORS_URL, DEMO_OVERPASS_URL, demoDatabaseUrl, demoEnv } from "../../scripts/demo/setup.mjs";

describe("demo instance guard rails", () => {
  const dir = path.join("/tmp", "duomogrid-demo-test");
  const own = `file:${path.join(dir, "demo.db")}`;

  it("uses its own temporary database", () => {
    expect(demoDatabaseUrl(undefined, dir)).toBe(own);
    expect(demoDatabaseUrl(own, dir)).toBe(own);
  });

  it.each(["file:./data/app.db", "file:/var/lib/duomogrid/app.db", `${own}.bak`])("refuses DATABASE_URL=%s", (url) => {
    expect(() => demoDatabaseUrl(url, dir)).toThrow(/refuses DATABASE_URL/);
  });

  it("fails every outgoing request and names only the host", async () => {
    const original = globalThis.fetch;
    try {
      blockOutgoingRequests();
      for (const input of ["https://example.org/a?key=1", new URL("https://example.org/b"), new Request("https://example.org/c")]) {
        await expect(fetch(input)).rejects.toThrow("The demo makes no outgoing requests (example.org).");
      }
    } finally {
      globalThis.fetch = original;
    }
  });

  it("answers the places lookup itself, around the asked point", async () => {
    const original = globalThis.fetch;
    try {
      blockOutgoingRequests();
      const ask = (data: string) => fetch(DEMO_OVERPASS_URL, { method: "POST", body: new URLSearchParams({ data }) });
      const { elements } = await (await ask("node(around:2000,48.000000,11.000000);")).json();
      expect(elements[0]).toMatchObject({ tags: { name: "Demo Market" }, lat: 48.0031, lon: 11 });
      await expect(ask("node;")).rejects.toThrow("query without a point");
    } finally {
      globalThis.fetch = original;
    }
  });

  it("answers the travel times itself, one for each place", async () => {
    const original = globalThis.fetch;
    try {
      blockOutgoingRequests();
      const body = JSON.stringify({ locations: [[11, 48], [11, 48.1], [11, 48.2]] });
      const answer = await (await fetch(`${DEMO_ORS_URL}/v2/matrix/driving-car`, { method: "POST", body })).json();
      expect(answer).toEqual({ durations: [[1020, 1920]] });
    } finally {
      globalThis.fetch = original;
    }
  });

  it("stops the script before it builds or starts anything", () => {
    const run = spawnSync(process.execPath, ["scripts/demo/instance.mjs"], {
      env: { ...process.env, DATABASE_URL: "file:./data/app.db" },
      encoding: "utf8",
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("refuses DATABASE_URL");
    expect(run.stdout).not.toContain("DEMO_READY");
  });

  it("seeds every listing with its exposé text", () => {
    for (const { body, saves } of DEMO_LISTINGS) {
      const parsed = parseIngest({ ...body, ...(saves[0].priceEur ? { priceEur: saves[0].priceEur } : {}) });
      expect(parsed, body.title).toMatchObject({
        ok: true,
        listing: { description: { object: expect.any(String), location: expect.any(String) } },
      });
    }
  });

  // `.env` never overrides a variable that is already set, so the demo sets every one a `.env` can carry.
  it("sets every setting of .env.example, so a developer's .env changes nothing", () => {
    const keys = [...fs.readFileSync(".env.example", "utf8").matchAll(/^([A-Z_]+)=/gm)].map((match) => match[1]);
    const set = Object.keys(demoEnv(dir));
    // PORT is only read by src/server.ts, which the demo does not use.
    expect(keys.filter((key) => key !== "PORT" && !set.includes(key))).toEqual([]);
  });
});
