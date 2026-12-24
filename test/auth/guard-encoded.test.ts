import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

describe("ingest guard", () => {
  clearIngestTokenAfterEach();

  it("guards a percent-encoded spelling of a guarded path", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    for (const url of ["/%6Cistings", "/%65vents", "/%61ssumptions", "/listings/x/%65vents/y"]) {
      const method = url.endsWith("/y") ? "DELETE" : "GET";
      expect((await app.inject({ method, url })).statusCode, url).toBe(401);
    }
    await app.close();
  });
});
