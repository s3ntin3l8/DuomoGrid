import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";

describe("desk icons", () => {
  const cwd = process.cwd();
  let dir = "";

  afterEach(() => {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("serves the built desk's touch icon without a token", async () => {
    // A stand-in build, so the test neither needs nor touches web/dist.
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "vitest-icons-"));
    fs.mkdirSync(path.join(dir, "web/dist"), { recursive: true });
    fs.copyFileSync(path.join(cwd, "web/public/apple-touch-icon.png"), path.join(dir, "web/dist/apple-touch-icon.png"));
    fs.symlinkSync(path.join(cwd, "drizzle"), path.join(dir, "drizzle"));
    process.chdir(dir);
    const app = await buildApp();
    try {
      const response = await app.inject({ method: "GET", url: "/apple-touch-icon.png" });
      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("image/png");
    } finally {
      await app.close();
    }
  });
});
