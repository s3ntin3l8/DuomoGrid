import { afterEach } from "vitest";

/** Call inside a describe: the token one test sets must not leak into the next. */
export function clearIngestTokenAfterEach(): void {
  afterEach(() => {
    delete process.env.INGEST_TOKEN;
  });
}
