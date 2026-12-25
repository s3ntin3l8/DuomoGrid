# --- Full dependencies (incl. dev) for building ---
FROM node:26-slim AS deps
WORKDIR /app
# Tolerate transient registry hiccups (e.g. ECONNRESET) during install.
ENV NPM_CONFIG_FETCH_RETRIES=5 \
    NPM_CONFIG_FETCH_RETRY_MINTIMEOUT=20000 \
    NPM_CONFIG_FETCH_RETRY_MAXTIMEOUT=120000
COPY package.json package-lock.json ./
# Skip install lifecycle (e.g. node-gyp rebuild for native modules). The
# only native dependency here is better-sqlite3, which ships prebuilds
# inside its npm tarball (prebuilds/<platform>-<arch>.node) and is loaded
# directly via require(). node:26-slim has no Python, so node-gyp fails.
RUN npm ci --ignore-scripts

# --- Compile TypeScript to dist/ ---
FROM node:26-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# --- Production-only dependencies ---
FROM node:26-slim AS prod-deps
WORKDIR /app
ENV NPM_CONFIG_FETCH_RETRIES=5 \
    NPM_CONFIG_FETCH_RETRY_MINTIMEOUT=20000 \
    NPM_CONFIG_FETCH_RETRY_MAXTIMEOUT=120000
COPY package.json package-lock.json ./
# Skip install lifecycle (see note in the deps stage above).
RUN npm ci --omit=dev --ignore-scripts

# --- Minimal runtime image ---
FROM node:26-slim AS production
WORKDIR /app
ENV NODE_ENV=production

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/web/dist ./web/dist
COPY --from=build /app/package.json ./
# Migrations are applied at startup by ensureDb() (resolves ./drizzle).
COPY --from=build /app/drizzle ./drizzle
# District sale bands. Not under /app/data: that path is the SQLite volume.
COPY --from=build /app/reference/ak-oga ./reference/ak-oga
# Census rents for the value estimate.
COPY --from=build /app/reference/zensus-2022 ./reference/zensus-2022

# Writable data dir for the default SQLite database, owned by the non-root user.
RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/server.js"]
