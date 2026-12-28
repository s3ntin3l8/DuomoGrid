import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { afterAll, beforeEach, vi } from "vitest";

// Give every test file an isolated SQLite database so parallel workers never
// contend on the default ./data/app.db file. Tests that need specific values
// (e.g. the env defaults test) override or delete these before building the app.
const tmpDb = path.join(
  os.tmpdir(),
  `vitest-${process.pid}-${crypto.randomBytes(4).toString("hex")}.db`,
);

process.env.DATABASE_URL = `file:${tmpDb}`;
// Image copies would otherwise land in one `images` directory shared by every file in the temp directory.
const tmpImages = fs.mkdtempSync(path.join(os.tmpdir(), "vitest-images-"));
process.env.IMAGE_DIR = tmpImages;
const tmpAttachments = fs.mkdtempSync(path.join(os.tmpdir(), "vitest-attachments-"));
process.env.ATTACHMENT_DIR = tmpAttachments;

// The suite must not depend on an external service. The server reads the Bundesbank's
// interest rates and the Destatis energy prices, so a request to /assumptions would
// otherwise reach out over the network on every run. Every test gets a fetch that
// fails, which is the case the server has to survive anyway: a market that cannot be
// read keeps the last known values. A test that needs real figures stubs its own.
// Opening a listing with a point would ask Overpass in the background. A test of that sets the URL itself.
process.env.OVERPASS_URL = "";
// And for the flood map.
process.env.FLOOD_LOOKUP = "off";
// And for the heritage map.
process.env.HERITAGE_LOOKUP = "off";
// And for the Breitbandatlas.
process.env.BROADBAND_LOOKUP = "off";
// The same for the travel times: a developer's key must not turn them on.
process.env.ORS_API_KEY = "";
// And for notifications.
process.env.NTFY_URL = "";
process.env.NTFY_TOKEN = "";
process.env.PUBLIC_URL = "";

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      throw new Error(`The test suite must not reach the network (${url}).`);
    }),
  );
});

afterAll(() => {
  fs.rmSync(tmpDb, { force: true });
  fs.rmSync(tmpImages, { recursive: true, force: true });
  fs.rmSync(tmpAttachments, { recursive: true, force: true });
});
