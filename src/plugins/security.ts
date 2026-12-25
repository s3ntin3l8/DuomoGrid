import fp from "fastify-plugin";
import type { FastifyInstance } from "fastify";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import cors from "@fastify/cors";
import { IMAGE_HOSTS } from "../domain/types.js";

/** The inline script of web/index.html, which sets the theme before the first paint. A test recomputes it. */
const THEME_SCRIPT_HASH = "'sha256-3JZkTv4xyMSuwofUbSjM5GKDSDPn9/EYXJGaVNPE2Mw='"; // pragma: allowlist secret

export const securityPlugin = fp(async (app: FastifyInstance) => {
  // The desk map loads its basemap from OpenFreeMap. Helmet's default-src
  // 'self' would block the style, sprites and tiles, and the MapLibre worker
  // is served from this origin (or a blob URL).
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        "script-src": ["'self'", THEME_SCRIPT_HASH],
        "connect-src": ["'self'", "https://tiles.openfreemap.org"],
        "img-src": ["'self'", "data:", "blob:", "https://tiles.openfreemap.org", ...IMAGE_HOSTS.map((host) => `https://${host}`)],
        "worker-src": ["'self'", "blob:"],
      },
    },
  });

  // Basic abuse protection. Tune via RATE_LIMIT_MAX / RATE_LIMIT_WINDOW.
  await app.register(rateLimit, {
    max: app.config.RATE_LIMIT_MAX,
    timeWindow: app.config.RATE_LIMIT_WINDOW,
  });

  // CORS is disabled by default. Set CORS_ORIGIN to a comma-separated allowlist
  // (e.g. "https://app.example.com,https://admin.example.com") to enable it.
  const allowlist = app.config.CORS_ORIGIN.split(",")
    .map((o) => o.trim())
    .filter((o) => o.length > 0);

  await app.register(cors, {
    origin: allowlist.length > 0 ? allowlist : false,
  });
});
