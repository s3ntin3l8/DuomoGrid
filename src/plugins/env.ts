import fp from "fastify-plugin";
import env from "@fastify/env";
import { isIP } from "node:net";

const schema = {
  type: "object",
  required: [],
  properties: {
    NODE_ENV: {
      type: "string",
      default: "development",
      enum: ["development", "production", "test"],
    },
    PORT: {
      type: "number",
      default: 3000,
    },
    LOG_LEVEL: {
      type: "string",
      default: "info",
      enum: ["fatal", "error", "warn", "info", "debug", "trace"],
    },
    DATABASE_URL: {
      type: "string",
      default: "file:./data/app.db",
    },
    // Where the image copies go. Empty means an `images` directory next to the SQLite file.
    IMAGE_DIR: {
      type: "string",
      default: "",
    },
    // Where the household's own files go. Empty means an `attachments` directory next to the SQLite file.
    ATTACHMENT_DIR: {
      type: "string",
      default: "",
    },
    // Where the daily backup goes. Empty means no backup.
    BACKUP_DIR: {
      type: "string",
      default: "",
    },
    // How many database copies stay in BACKUP_DIR.
    BACKUP_KEEP: {
      type: "integer",
      default: 14,
      minimum: 1,
    },
    DB_ENCRYPTION_KEY: {
      type: "string",
      default: "",
    },
    CORS_ORIGIN: {
      type: "string",
      default: "",
    },
    RATE_LIMIT_MAX: {
      type: "number",
      default: 100,
    },
    RATE_LIMIT_WINDOW: {
      type: "string",
      default: "1 minute",
    },
    INGEST_TOKEN: {
      type: "string",
      default: "",
    },
    // Header a forward-auth proxy sets. Empty leaves the bearer gate unchanged.
    // Honoured only together with an address-list TRUST_PROXY; see the guard.
    TRUSTED_AUTH_HEADER: {
      type: "string",
      default: "",
    },
    // Where the places near a listing are read from. Empty turns that off.
    OVERPASS_URL: {
      type: "string",
      default: "https://overpass-api.de/api/interpreter",
    },
    // Whether opening a listing asks the BfG's flood map about its exact point.
    FLOOD_LOOKUP: {
      type: "string",
      default: "on",
      enum: ["on", "off"],
    },
    // Whether opening a listing asks the Bundesnetzagentur's Breitbandatlas about its exact point.
    BROADBAND_LOOKUP: {
      type: "string",
      default: "on",
      enum: ["on", "off"],
    },
    // Whether opening a Bavarian listing asks the BLfD's heritage map about its exact point.
    HERITAGE_LOOKUP: {
      type: "string",
      default: "on",
      enum: ["on", "off"],
    },
    // Phone notifications through ntfy. An http(s) base URL; empty turns them off.
    NTFY_URL: {
      type: "string",
      default: "",
    },
    // Bearer token for that server, when it asks for one.
    NTFY_TOKEN: {
      type: "string",
      default: "",
    },
    // Where the desk is reached, for a tap on a notification.
    PUBLIC_URL: {
      type: "string",
      default: "",
    },
    // openrouteservice, for the travel times to the household's places. Off without a key.
    ORS_API_KEY: {
      type: "string",
      default: "",
    },
    ORS_URL: {
      type: "string",
      default: "https://api.heigit.org/openrouteservice",
    },
    AI_PROVIDER: {
      type: "string",
      default: "none",
      enum: ["none", "openai", "anthropic"],
    },
    AI_BASE_URL: {
      type: "string",
      default: "",
    },
    AI_API_KEY: {
      type: "string",
      default: "",
    },
    AI_MODEL: {
      type: "string",
      default: "",
    },
    // GENESIS personal token for the Destatis household energy prices. Empty leaves the energy
    // prices off; the market rates need no account at all.
    DESTATIS_API_TOKEN: {
      type: "string",
      default: "",
    },
    // Fallback for accounts without a token. A token needs no password.
    DESTATIS_API_USER: {
      type: "string",
      default: "",
    },
    DESTATIS_API_PASSWORD: {
      type: "string",
      default: "",
    },
  },
};

type TrustProxyFunction = (address: string, hop: number) => boolean;

/**
 * Parse TRUST_PROXY for Fastify's `trustProxy` option. Unset/empty/"false" means
 * don't trust X-Forwarded-* (the safe default: a client can't spoof its IP).
 * "true" trusts every hop, an integer trusts that many proxy hops, anything else
 * is a comma-separated list of proxy IPs/CIDRs (or proxy-addr keywords such as
 * "loopback"). Invalid values throw at boot, naming TRUST_PROXY.
 *
 * Fastify fixes this at construction, before the env plugin runs, so buildApp
 * reads it from process.env (like LOG_LEVEL) and it is deliberately not part of
 * the env schema.
 */
export function parseTrustProxy(
  raw: string | undefined,
): boolean | string[] | TrustProxyFunction {
  const value = (raw ?? "").trim();
  if (value === "" || value.toLowerCase() === "false") return false;
  if (value.toLowerCase() === "true") return true;
  // Fastify 5 treats a bare number as "trust nothing", so express the hop count
  // as a function: hop 0 is the socket peer, and hops below n are proxies.
  if (/^\d+$/.test(value)) {
    const hops = Number(value);
    return (_address, hop) => hop < hops;
  }
  const entries = value
    .split(",")
    .map((v) => v.trim())
    .filter((v) => v.length > 0);
  if (entries.length === 0) {
    throw new Error(
      `Invalid TRUST_PROXY "${value}": no addresses found; use false to disable`,
    );
  }
  for (const entry of entries) {
    if (!isValidProxyEntry(entry)) {
      throw new Error(
        `Invalid TRUST_PROXY entry "${entry}": expected true, a hop count, or a comma-separated list of IPs/CIDRs`,
      );
    }
  }
  return entries;
}

/**
 * Identity-header auth trusts only an address list. `true` and a hop count
 * trust the socket peer unconditionally, so a direct caller could forge the
 * header. Returns null for those forms.
 */
export function proxyAddressList(
  trust: ReturnType<typeof parseTrustProxy>,
): readonly string[] | null {
  return Array.isArray(trust) ? trust : null;
}

const PROXY_KEYWORDS = new Set(["loopback", "linklocal", "uniquelocal"]);

function isValidProxyEntry(entry: string): boolean {
  if (PROXY_KEYWORDS.has(entry)) return true;
  const [addr, mask, ...rest] = entry.split("/");
  const family = isIP(addr);
  if (family === 0 || rest.length > 0) return false;
  if (mask === undefined) return true;
  // proxy-addr also accepts an IPv4 netmask (10.0.0.0/255.0.0.0).
  if (family === 4 && isIP(mask) === 4) return true;
  if (!/^\d+$/.test(mask)) return false;
  return Number(mask) <= (family === 4 ? 32 : 128);
}

export const envPlugin = fp(async (app) => {
  await app.register(env, {
    schema: schema,
    dotenv: true,
  });
});

declare module "fastify" {
  interface FastifyInstance {
    config: {
      NODE_ENV: "development" | "production" | "test";
      PORT: number;
      LOG_LEVEL: "fatal" | "error" | "warn" | "info" | "debug" | "trace";
      DATABASE_URL: string;
      IMAGE_DIR: string;
      ATTACHMENT_DIR: string;
      BACKUP_DIR: string;
      BACKUP_KEEP: number;
      DB_ENCRYPTION_KEY: string;
      CORS_ORIGIN: string;
      RATE_LIMIT_MAX: number;
      RATE_LIMIT_WINDOW: string;
      INGEST_TOKEN: string;
      TRUSTED_AUTH_HEADER: string;
      OVERPASS_URL: string;
      FLOOD_LOOKUP: "on" | "off";
      HERITAGE_LOOKUP: "on" | "off";
      BROADBAND_LOOKUP: "on" | "off";
      NTFY_URL: string;
      NTFY_TOKEN: string;
      PUBLIC_URL: string;
      ORS_API_KEY: string;
      ORS_URL: string;
      AI_PROVIDER: "none" | "openai" | "anthropic";
      AI_BASE_URL: string;
      AI_API_KEY: string;
      AI_MODEL: string;
      DESTATIS_API_TOKEN: string;
      DESTATIS_API_USER: string;
      DESTATIS_API_PASSWORD: string;
    };
    /**
     * Address list passed to Fastify as `trustProxy`, or null when that option
     * is off, `true`, or a hop count. Set in `buildApp` from the same value,
     * because Fastify freezes `trustProxy` at construction and it is not on
     * `app.config`. Identity-header auth reads this, not `request.ip`.
     */
    proxyAddresses: readonly string[] | null;
    /**
     * `proxyAddresses` compiled once at boot, or null when there is no address
     * list. The guard calls this instead of compiling on every request.
     */
    trustedPeer: ((address: string, hop: number) => boolean) | null;
  }
}
