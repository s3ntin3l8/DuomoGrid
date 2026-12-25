// `make demo`: a throwaway, seeded desk on 127.0.0.1. Builds the server and the desk, prints DEMO_READY, and deletes
// its temp folder on exit. `DEMO_PORT` picks a port (the visual check needs a fixed one); without it, a free one.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { seedDemo } from "./seed.mjs";
import { blockOutgoingRequests, demoDatabaseUrl, demoEnv } from "./setup.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "duomogrid-demo-"));
process.on("exit", () => fs.rmSync(dir, { recursive: true, force: true }));
let app;
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    void Promise.resolve(app?.close()).finally(() => process.exit(0));
  });
}

try {
  // Before anything else runs: a DATABASE_URL from outside stops the demo here.
  demoDatabaseUrl(process.env.DATABASE_URL, dir);
  execFileSync("npm", ["run", "build"], { cwd: root, stdio: "inherit" });

  Object.assign(process.env, demoEnv(dir));
  blockOutgoingRequests();
  process.chdir(root);
  const { buildApp } = await import(pathToFileURL(path.join(root, "dist/app.js")).href);
  app = await buildApp();
  await seedDemo(app);
  const url = await app.listen({ host: "127.0.0.1", port: Number(process.env.DEMO_PORT ?? 0) });
  console.log(`DEMO_READY ${url}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
