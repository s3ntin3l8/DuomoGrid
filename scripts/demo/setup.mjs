// The demo's guard rails: its own throwaway database, a closed environment, no outgoing requests.
import path from "node:path";

/** Only the demo script knows this token. It is not a default anywhere in the server. */
export const DEMO_TOKEN = "demo-token";

/** The demo's "today". `visual/scenes.json` fixes the browser clock to the same instant. */
export const DEMO_NOW = "2026-10-01T09:00:00.000Z";

/**
 * The demo only ever opens the SQLite file it made in its own temp folder. A shell-exported `DATABASE_URL` that points
 * anywhere else is refused, not silently replaced; one in a copied `.env` never applies, because `demoEnv` has already
 * set the variable.
 */
export function demoDatabaseUrl(requested, dir) {
  const own = `file:${path.join(dir, "demo.db")}`;
  if (requested && requested !== own) {
    throw new Error(`The demo uses its own temporary database and refuses DATABASE_URL=${requested}. Unset it.`);
  }
  return own;
}

/**
 * Every setting the server reads, so that a developer's `.env` or shell changes nothing: `.env` never overrides a
 * variable that is already set, even an empty one.
 */
export function demoEnv(dir) {
  return {
    NODE_ENV: "development",
    LOG_LEVEL: "warn",
    DATABASE_URL: demoDatabaseUrl(undefined, dir),
    IMAGE_DIR: path.join(dir, "images"),
    ATTACHMENT_DIR: path.join(dir, "attachments"),
    // No backup: the demo writes nothing outside its temp folder.
    BACKUP_DIR: "",
    BACKUP_KEEP: "14",
    DB_ENCRYPTION_KEY: "",
    CORS_ORIGIN: "",
    // A visual check loads the desk many times from one address.
    RATE_LIMIT_MAX: "100000",
    RATE_LIMIT_WINDOW: "1 minute",
    INGEST_TOKEN: DEMO_TOKEN,
    TRUSTED_AUTH_HEADER: "",
    TRUST_PROXY: "",
    AI_PROVIDER: "none",
    AI_BASE_URL: "",
    AI_API_KEY: "",
    AI_MODEL: "",
    DESTATIS_API_TOKEN: "",
    DESTATIS_API_USER: "",
    DESTATIS_API_PASSWORD: "",
    DEMO_NOW,
  };
}

/**
 * Every outgoing lookup (market data, land values, AI, image downloads) goes through `fetch`. In the demo it always
 * fails, which the server treats as "not readable".
 */
export function blockOutgoingRequests() {
  globalThis.fetch = async (input) => {
    const url = typeof input === "string" ? input : (input.url ?? String(input));
    throw new Error(`The demo makes no outgoing requests (${new URL(url).host}).`);
  };
}
