import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";

describe("desk fonts", () => {
  const cwd = process.cwd();
  let dir = "";

  afterEach(() => {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("serves the built desk's fonts from this origin", async () => {
    // A stand-in build, so the test neither needs nor touches web/dist.
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "vitest-fonts-"));
    fs.mkdirSync(path.join(dir, "web/dist/fonts"), { recursive: true });
    fs.writeFileSync(path.join(dir, "web/dist/fonts/inter.woff2"), "wOF2");
    fs.symlinkSync(path.join(cwd, "drizzle"), path.join(dir, "drizzle"));
    process.chdir(dir);
    const app = await buildApp();
    try {
      const response = await app.inject({ method: "GET", url: "/fonts/inter.woff2" });
      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("font/woff2");
      expect(response.headers["content-security-policy"]).toContain("default-src 'self'");
    } finally {
      await app.close();
    }
  });
});
