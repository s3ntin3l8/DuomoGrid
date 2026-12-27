import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import { asc, eq } from "drizzle-orm";
import { installIngestGuard } from "../auth/guard.js";
import { normalizeAssumptions } from "../domain/assumptions.js";
import { applySuggestion, genesisNote, pinField, readMarketSnapshot, refreshAssumptions, suggestionsFor, type EnergyPrices, type MarketField, type MarketSnapshot } from "../domain/suggestions.js";
import { DEFAULT_ASSUMPTIONS, STATES, type Assumptions } from "../domain/types.js";
import { assumptionSets, settings } from "../db/schema.js";
import { now as today } from "../services/clock.js";

/** How long a market snapshot is reused before it is fetched again. */
const SNAPSHOT_MAX_AGE_MS = 6 * 60 * 60 * 1000;
/** How long a failed read is remembered before it is tried again. */
const FAILED_RETRY_MS = 5 * 60 * 1000;

/** Every field a refresh may move, in the order the desk shows them. */
const MARKET_FIELDS: MarketField[] = ["interest", "notary", "register", "commission", "constructionCostIndex", "electric", "gas", "district", "oil", "biomass", "unknown"];

/** The longest name a set may have, counted in characters rather than UTF-16 units. */
const SET_NAME_MAX = 40;

/** A set's name, trimmed, or null when it is not 1 to 40 characters of text. */
function setName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.normalize("NFC").trim();
  const length = [...name].length;
  return length >= 1 && length <= SET_NAME_MAX ? name : null;
}

/** A stored body, always read through `normalizeAssumptions` so a newer field gets its default. */
function readBody(raw: string): Assumptions {
  try {
    return normalizeAssumptions(JSON.parse(raw));
  } catch {
    return DEFAULT_ASSUMPTIONS;
  }
}

function presentSet(row: typeof assumptionSets.$inferSelect) {
  const body = readBody(row.body);
  return {
    id: row.id,
    name: row.name,
    updatedAt: row.updatedAt,
    // The desk compares these with the live assumptions to mark the set in use.
    assumptions: body,
    summary: {
      // In percent mode the amount depends on a price, so there is no figure to show.
      equityEur: body.equityMode === "eur" ? body.equityEur : null,
      interestPercent: body.interestPercent,
      monthlyBudgetEur: body.monthlyBudgetEur,
    },
  };
}

export async function assumptionsRoute(app: FastifyInstance) {
  installIngestGuard(app, "/assumptions");

  function readSetting(key: string): string | null {
    const row = app.db.select().from(settings).where(eq(settings.key, key)).all()[0];
    return row?.value ?? null;
  }

  function writeSetting(key: string, value: string) {
    const existing = app.db.select().from(settings).where(eq(settings.key, key)).all()[0];
    if (existing) {
      app.db.update(settings).set({ value }).where(eq(settings.key, key)).run();
    } else {
      app.db.insert(settings).values({ key, value }).run();
    }
  }

  function current(): Assumptions {
    const raw = readSetting("assumptions");
    return raw ? readBody(raw) : DEFAULT_ASSUMPTIONS;
  }

  function save(assumptions: Assumptions) {
    writeSetting("assumptions", JSON.stringify(assumptions));
  }

  /**
   * The market snapshot is cached, so opening the settings does not ask the Bundesbank on every
   * load. A snapshot that cannot be read keeps the last one, so a network problem never empties
   * the desk.
   */
  let cached: { snapshot: MarketSnapshot; at: number } | null = null;
  /**
   * A read that failed, and when it may be tried again. It is kept apart from the freshness
   * clock, which belongs to the last good read: a failure must not push the next attempt out to
   * the end of the good snapshot's life.
   */
  let failed: { snapshot: MarketSnapshot; until: number } | null = null;

  /**
   * A snapshot with nothing usable in it is not worth showing.
   *
   * A published rate of zero is a figure, not a missing one, so this compares against null rather
   * than testing truthiness.
   */
  function isEmpty(snapshot: MarketSnapshot): boolean {
    const hasRates = snapshot.rates?.secured10yPercent != null;
    const hasEnergy = snapshot.energy?.electricityEurPerKwh != null || snapshot.energy?.gasEurPerKwh != null;
    const hasOil = snapshot.oil?.eurPerKwh != null;
    const hasIndex = snapshot.construction?.value != null;
    return !hasRates && !hasEnergy && !hasOil && !hasIndex;
  }

  /** The snapshot we already have, from memory or from the stored row. */
  function knownSnapshot(): MarketSnapshot | null {
    const stored = readSetting("market:snapshot");
    const previous = stored ? (parseSnapshot(stored) ?? null) : null;
    return cached?.snapshot ?? previous ?? null;
  }

  /**
   * The oil price needs no account, so it can be read while the Bundesbank cannot. That read
   * must not replace the rates already known with nothing.
   */
  function keepRates(fresh: MarketSnapshot, otherKept: boolean): MarketSnapshot {
    const known = knownSnapshot()?.rates;
    const rates = known?.secured10yPercent != null ? known : fresh.rates;
    const lastKnown = rates === known || otherKept ? " The last known values are still in use." : "";
    return { ...fresh, rates, note: `The interest rates could not be read.${lastKnown}` };
  }

  /** The energy prices of a new read, each one it lacks taken from the last known ones. */
  function mergeEnergy(fresh: EnergyPrices | null, known: EnergyPrices | null): EnergyPrices | null {
    if (!fresh || !known) return fresh ?? known;
    const electricity = fresh.electricityEurPerKwh != null ? fresh : known;
    const gas = fresh.gasEurPerKwh != null ? fresh : known;
    return {
      ...fresh,
      asOf: gas.gasAsOf || electricity.electricityAsOf,
      electricityEurPerKwh: electricity.electricityEurPerKwh,
      electricityAsOf: electricity.electricityAsOf,
      gasEurPerKwh: gas.gasEurPerKwh,
      gasAsOf: gas.gasAsOf,
    };
  }

  /**
   * One GENESIS table can fail while the rest is read. With an account, what the new read lacks
   * keeps its last known figure, and `missing` says that the read has to be tried again.
   */
  function keepGenesis(fresh: MarketSnapshot, account: boolean) {
    if (!account) return { snapshot: fresh, missing: false, kept: false };
    const known = knownSnapshot();
    const lacksElectricity = fresh.energy?.electricityEurPerKwh == null;
    const lacksGas = fresh.energy?.gasEurPerKwh == null;
    const keptEnergy =
      (lacksElectricity && known?.energy?.electricityEurPerKwh != null) || (lacksGas && known?.energy?.gasEurPerKwh != null);
    const keptIndex = !fresh.construction && known?.construction != null;
    const kept = keptEnergy || keptIndex;
    const snapshot: MarketSnapshot = {
      ...fresh,
      energy: mergeEnergy(fresh.energy, known?.energy ?? null),
      construction: fresh.construction ?? known?.construction ?? null,
      // A price that was kept counts as not read, even when the other one came through.
      note: kept ? genesisNote(keptEnergy ? null : fresh.energy, fresh.construction, true, true) : fresh.note,
    };
    return { snapshot, missing: lacksElectricity || lacksGas || !fresh.construction, kept };
  }

  /**
   * Read the market and store the result.
   *
   * A feed that cannot be read keeps the last snapshot: a network problem never empties the desk
   * and never turns a figure into zero.
   */
  async function readSnapshot(): Promise<MarketSnapshot> {
    const credentials = genesisCredentials();
    const read = await readMarketSnapshot(credentials).catch(() => null);
    // The failures are for the log. The desk and the stored row get the snapshot alone.
    let fresh: MarketSnapshot | null = null;
    if (read) {
      const { failures, ...rest } = read;
      fresh = rest;
      if (failures.length > 0) {
        const reasons = failures.map(({ table, reason }) => `${table}: ${reason}`).join(" | ");
        app.log.warn({ failures }, `GENESIS tables could not be read. ${reasons}`);
      }
    }
    if (fresh && !isEmpty(fresh)) {
      // The rates come back as an object of nulls when the Bundesbank cannot be read.
      const ratesRead = fresh.rates?.secured10yPercent != null;
      const genesis = keepGenesis(fresh, credentials != null);
      const next = ratesRead ? genesis.snapshot : keepRates(genesis.snapshot, genesis.kept);
      const complete = ratesRead && !genesis.missing;
      // Without the rates, or a GENESIS figure of a configured account, this is not a good read:
      // the freshness clock stays where it was, and the failure window below brings the next attempt.
      cached = { snapshot: next, at: complete ? Date.now() : (cached?.at ?? 0) };
      failed = complete ? null : { snapshot: next, until: Date.now() + FAILED_RETRY_MS };
      writeSetting("market:snapshot", JSON.stringify(next));
      return next;
    }
    const fallback = knownSnapshot();
    // A failed read is remembered for a short while, so an offline host does not pay the timeout
    // on every request. The market may come back at any moment, so the window is short.
    //
    // The snapshot carries the note, so every request in that window says the figures are the
    // last known ones. Without it a stale rate would read as a current one.
    //
    // The freshness clock is left alone: it belongs to the last **good** read. Moving it here
    // would push the next attempt six hours out instead of five minutes.
    const stale: MarketSnapshot = fallback
      ? { ...fallback, note: "The market data could not be read. The last known values are still in use." }
      : { rates: null, energy: null, oil: null, construction: null, fetchedAt: today().toISOString(), note: "The market data could not be read." };
    failed = { snapshot: stale, until: Date.now() + FAILED_RETRY_MS };
    return stale;
  }

  /**
   * The snapshot the desk gets.
   *
   * The market is read in the background, so opening the desk never waits on the network. The
   * figures on screen are the last ones read, which is what the desk needs anyway. When there is
   * nothing to show yet, the read is awaited, because there is nothing else to put on screen.
   */
  async function snapshot(force: boolean): Promise<MarketSnapshot> {
    const now = Date.now();
    const known = knownSnapshot();
    if (force) return readSnapshot();
    // A read that failed is remembered for a few minutes, so an offline host does not pay the
    // timeout on every request. Past that window the market is tried again in the background.
    if (failed && now < failed.until) return failed.snapshot;
    if (failed) {
      // The window has passed, so the market is tried again. The remembered snapshot is still
      // what the desk shows meanwhile, note and all, until the new read lands.
      const remembered = failed.snapshot;
      failed = null;
      void readSnapshot().catch(() => undefined);
      return remembered;
    }
    const stale = !cached || now - cached.at >= SNAPSHOT_MAX_AGE_MS;
    if (!stale && known) return known;
    if (!known) return readSnapshot();
    // There is a snapshot to show, so the read happens in the background and the desk goes on.
    void readSnapshot().catch(() => undefined);
    return known;
  }

  function genesisCredentials() {
    const token = app.config.DESTATIS_API_TOKEN.trim();
    if (token) return { username: token };
    const user = app.config.DESTATIS_API_USER.trim();
    const password = app.config.DESTATIS_API_PASSWORD.trim();
    if (user && password) return { username: user, password };
    return null;
  }

  /**
   * Read a stored snapshot back.
   *
   * The row is checked field by field, because a row that is not shaped like a snapshot must not
   * reach the desk: the desk calls `toFixed` on these figures, and a string where a number belongs
   * would take the whole route down.
   */
  function parseSnapshot(raw: string): MarketSnapshot | null {
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return null;
    }
    if (!body || typeof body !== "object") return null;
    const row = body as Record<string, unknown>;
    const rates = row.rates && typeof row.rates === "object" ? (row.rates as Record<string, unknown>) : null;
    const energy = row.energy && typeof row.energy === "object" ? (row.energy as Record<string, unknown>) : null;
    const oil = row.oil && typeof row.oil === "object" ? (row.oil as Record<string, unknown>) : null;
    const construction = row.construction && typeof row.construction === "object" ? (row.construction as Record<string, unknown>) : null;
    const numberOrNull = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
    const text = (value: unknown): string => (typeof value === "string" ? value : "");
    const oilEurPerKwh = numberOrNull(oil?.eurPerKwh);
    const oilEurPer1000Litres = numberOrNull(oil?.eurPer1000Litres);
    const indexValue = numberOrNull(construction?.value);
    const history = Array.isArray(rates?.history)
      ? rates.history.flatMap((point) => {
          const item = point && typeof point === "object" ? (point as Record<string, unknown>) : null;
          const percent = numberOrNull(item?.percent);
          return percent == null ? [] : [{ period: text(item?.period), percent }];
        })
      : [];
    return {
      rates: rates
        ? {
            asOf: text(rates.asOf),
            secured10yPercent: numberOrNull(rates.secured10yPercent),
            unsecured10yPercent: numberOrNull(rates.unsecured10yPercent),
            allNewPercent: numberOrNull(rates.allNewPercent),
            floatingPercent: numberOrNull(rates.floatingPercent),
            secured10yLowPercent: numberOrNull(rates.secured10yLowPercent),
            secured10yHighPercent: numberOrNull(rates.secured10yHighPercent),
            secured10yRangeMonths: typeof rates.secured10yRangeMonths === "number" ? rates.secured10yRangeMonths : 0,
            history,
            spreadPercent: numberOrNull(rates.spreadPercent),
            source: text(rates.source),
            preliminary: rates.preliminary === true,
            fetchedAt: text(rates.fetchedAt),
          }
        : null,
      energy: energy
        ? {
            asOf: text(energy.asOf),
            electricityEurPerKwh: numberOrNull(energy.electricityEurPerKwh),
            electricityAsOf: text(energy.electricityAsOf),
            gasEurPerKwh: numberOrNull(energy.gasEurPerKwh),
            gasAsOf: text(energy.gasAsOf),
            source: text(energy.source),
            fetchedAt: text(energy.fetchedAt),
          }
        : null,
      // Without both figures there is no price: the desk formats them, and neither may become 0.
      oil:
        oil && oilEurPerKwh != null && oilEurPer1000Litres != null
          ? {
              eurPerKwh: oilEurPerKwh,
              eurPer1000Litres: oilEurPer1000Litres,
              asOf: text(oil.asOf),
              source: text(oil.source),
              fetchedAt: text(oil.fetchedAt),
            }
          : null,
      // A snapshot stored before there was an index has none.
      construction:
        construction && indexValue != null
          ? {
              value: indexValue,
              asOf: text(construction.asOf),
              source: text(construction.source),
              fetchedAt: text(construction.fetchedAt),
            }
          : null,
      fetchedAt: text(row.fetchedAt),
      note: typeof row.note === "string" ? row.note : null,
    };
  }

  async function assumptionsResponse(assumptions: Assumptions) {
    const market = await snapshot(false);
    return { assumptions, states: STATES, market, suggestions: suggestionsFor(market) };
  }

  app.get("/assumptions", async () => assumptionsResponse(current()));

  /**
   * Read the market again and move the values that follow it. A value the owner typed, and a
   * value that is still the shipped default, stay where they are.
   */
  app.post("/assumptions/refresh", async () => {
    const assumptions = current();
    const market = await snapshot(true);
    const suggestions = suggestionsFor(market);
    const refreshed = refreshAssumptions(assumptions, suggestions);
    save(refreshed);
    return { assumptions: refreshed, states: STATES, market, suggestions };
  });

  app.put("/assumptions", async (request) => {
    const body = request.body && typeof request.body === "object" ? (request.body as Record<string, unknown>) : {};
    const assumptions = normalizeAssumptions(body);
    // A field the owner names in `accept` takes the market figure, and only that field moves.
    const market = await snapshot(false);
    const suggestions = suggestionsFor(market);
    let next = assumptions;
    const accepted = Array.isArray(body.accept) ? body.accept.filter((name): name is string => typeof name === "string") : [];
    const pinned = Array.isArray(body.pin) ? body.pin.filter((name): name is string => typeof name === "string") : [];
    for (const field of MARKET_FIELDS) {
      if (!accepted.includes(field)) continue;
      const suggestion =
        field === "interest" || field === "notary" || field === "register" || field === "commission" || field === "constructionCostIndex"
          ? suggestions[field]
          : suggestions.energy[field] ?? null;
      next = applySuggestion(next, field, suggestion);
    }
    for (const field of MARKET_FIELDS) {
      if (!pinned.includes(field)) continue;
      next = pinField(next, field);
    }
    save(next);
    return { assumptions: next, states: STATES, market, suggestions };
  });

  function findSet(id: string) {
    return app.db.select().from(assumptionSets).where(eq(assumptionSets.id, id)).all()[0];
  }

  /**
   * Whether another set already has this name, ignoring case. The handlers do not await between
   * this check and their write, so two requests cannot both pass it.
   */
  function nameTaken(name: string, exceptId?: string): boolean {
    const folded = name.toLowerCase();
    return app.db
      .select()
      .from(assumptionSets)
      .all()
      .some((row) => row.id !== exceptId && row.name.toLowerCase() === folded);
  }

  const NAME_ERROR = `name must be 1 to ${SET_NAME_MAX} characters.`;
  const TAKEN_ERROR = "A set with this name already exists.";
  const MISSING_ERROR = "Assumption set not found.";

  app.get("/assumptions/sets", async () =>
    app.db.select().from(assumptionSets).orderBy(asc(assumptionSets.createdAt)).all().map(presentSet),
  );

  app.post("/assumptions/sets", async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = setName(body.name);
    if (!name) return reply.code(400).send({ error: NAME_ERROR });
    if (nameTaken(name)) return reply.code(409).send({ error: TAKEN_ERROR });
    const now = today().toISOString();
    const row = { id: crypto.randomUUID(), name, body: JSON.stringify(current()), createdAt: now, updatedAt: now };
    app.db.insert(assumptionSets).values(row).run();
    return reply.code(201).send(presentSet(row));
  });

  app.put<{ Params: { id: string } }>("/assumptions/sets/:id", async (request, reply) => {
    const row = findSet(request.params.id);
    if (!row) return reply.code(404).send({ error: MISSING_ERROR });
    const body = (request.body ?? {}) as Record<string, unknown>;
    if (body.fromCurrent !== undefined && body.fromCurrent !== true) {
      return reply.code(400).send({ error: "fromCurrent must be true when it is given." });
    }
    if (body.name === undefined && body.fromCurrent === undefined) {
      return reply.code(400).send({ error: "Give a name, fromCurrent, or both." });
    }
    const name = body.name === undefined ? row.name : setName(body.name);
    if (!name) return reply.code(400).send({ error: NAME_ERROR });
    if (nameTaken(name, row.id)) return reply.code(409).send({ error: TAKEN_ERROR });
    const next = {
      ...row,
      name,
      body: body.fromCurrent === true ? JSON.stringify(current()) : row.body,
      updatedAt: today().toISOString(),
    };
    app.db.update(assumptionSets).set(next).where(eq(assumptionSets.id, row.id)).run();
    return presentSet(next);
  });

  app.delete<{ Params: { id: string } }>("/assumptions/sets/:id", async (request, reply) => {
    const row = findSet(request.params.id);
    if (!row) return reply.code(404).send({ error: MISSING_ERROR });
    app.db.delete(assumptionSets).where(eq(assumptionSets.id, row.id)).run();
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string } }>("/assumptions/sets/:id/activate", async (request, reply) => {
    const row = findSet(request.params.id);
    if (!row) return reply.code(404).send({ error: MISSING_ERROR });
    const assumptions = readBody(row.body);
    save(assumptions);
    return assumptionsResponse(assumptions);
  });
}
