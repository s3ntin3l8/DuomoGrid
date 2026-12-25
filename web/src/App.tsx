import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  extractListingWithAi,
  loadAiSettings,
  loadAiModels,
  loadAssumptions,
  loadListing,
  loadListingInquiry,
  loadListings,
  loadSession,
  rememberToken,
  removeListing,
  refreshMarketRates,
  saveAiSettings,
  saveAssumptions,
  saveListing,
  storedToken,
  testAiConnection,
  type AiSettingsPublic,
  type AiSettingsUpdate,
  type Assumptions,
  type DeskListing,
  type ListingPatch,
  type MarketSnapshot,
  type StateOption,
  type Suggestions,
} from "./api";
import { AiSettingsForm } from "./AiSettings";
import { AssumptionsForm } from "./Assumptions";
import { ChatPanel } from "./Chat";
import { Compare } from "./Compare";
import { Detail } from "./Detail";
import { failure, say, t, useLanguage, type Message } from "./i18n";
import { formatRoute, useRoute } from "./route";
import { Shell } from "./Shell";
import { DeskToken, StoredImage } from "./StoredImage";
import { eur, historyText, historyTone, perM2Text, statusLabel, STATUSES } from "./format";

const ListingMap = lazy(() => import("./Map").then((mod) => ({ default: mod.ListingMap })));

/**
 * The key the settings form is mounted under.
 *
 * Only the values count, not the provenance: a market refresh that moves no value must not
 * remount the form, or the owner loses the draft and the notice they just earned. A refresh that
 * does move a value remounts, which is right: the form then shows the new figure.
 *
 * The list is derived rather than written out, so a new assumption cannot be left out of it and
 * silently stop remounting the form.
 */
export function settingsKey(assumptions: Assumptions): string {
  // The values only, never the provenance. The heating rates carry their own, nested.
  const values = Object.entries(assumptions)
    .filter(([key]) => !key.endsWith("Provenance"))
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => [key, key === "energyRates" ? valueOnly(value) : value]);
  return JSON.stringify(values);
}

/** The heating rates without their origins, so a refreshed figure alone does not remount the form. */
function valueOnly(rates: unknown): unknown {
  if (!rates || typeof rates !== "object") return rates;
  const entries = Object.entries(rates as Record<string, unknown>)
    .filter(([key]) => !key.endsWith("Provenance"))
    .sort(([left], [right]) => left.localeCompare(right));
  return Object.fromEntries(entries);
}

function PriceMove({ row }: { row: DeskListing }) {
  const buy = row.listing.offer === "buy";
  const figure = perM2Text(buy, buy ? row.analysis.pricePerLivingM2 : row.analysis.rentPerM2);
  const text = [figure, historyText(row.priceHistory)].filter(Boolean).join(" · ");
  if (!text) return null;
  const tone = historyTone(row.priceHistory);
  return <small className={tone ? `per ${tone}` : "per"}>{text}</small>;
}

type OfferFilter = "all" | "buy" | "rent";
/** Kept for the tab, so the picks and the open listing survive a reload. */
const PICKS_KEY = "duomo.picks";
const OPEN_KEY = "duomo.open";

function storedPicks(): string[] {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(PICKS_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, 3) : [];
  } catch {
    return [];
  }
}

type Session = "checking" | "token" | "proxy";

export function App() {
  // Renders the whole desk again when the language changes.
  useLanguage();
  const [token, setToken] = useState(storedToken);
  const [authed, setAuthed] = useState(Boolean(storedToken()));
  const [session, setSession] = useState<Session>("checking");
  const [rows, setRows] = useState<DeskListing[]>([]);
  const [assumptions, setAssumptions] = useState<Assumptions | null>(null);
  const [market, setMarket] = useState<MarketSnapshot | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const discoverModels = useCallback((body: AiSettingsUpdate) => loadAiModels(token, body), [token]);
  const [aiSettings, setAiSettings] = useState<AiSettingsPublic | null>(null);
  const [states, setStates] = useState<StateOption[]>([]);
  const [failed, setError] = useState<Message | null>(null);
  const [offer, setOffer] = useState<OfferFilter>("all");
  const [status, setStatus] = useState("all");
  // The listing last opened, for the screens whose address names none. "" after a removal.
  const [lastId, setLastId] = useState<string | null>(() => sessionStorage.getItem(OPEN_KEY));
  const [picked, setPicked] = useState<string[]>(storedPicks);
  const [loaded, setLoaded] = useState(false);
  const { route, navigate } = useRoute();
  const { screen } = route;
  const routeId = screen === "listing" ? (route.id ?? null) : null;
  const [landPendingId, setLandPendingId] = useState<string | null>(null);
  const [landMissId, setLandMissId] = useState<string | null>(null);

  async function refresh(nextToken: string) {
    const [list, model, aiModel] = await Promise.all([
      loadListings(nextToken),
      loadAssumptions(nextToken),
      Promise.resolve(loadAiSettings?.(nextToken)).catch(() => null),
    ]);
    // The list is light again, so rows must ask for their detail again.
    asked.current.clear();
    setRows(list);
    setLoaded(true);
    // A pick whose listing is gone would still take one of the three places.
    setPicked((current) => current.filter((id) => list.some((row) => row.id === id)));
    setAssumptions(model.assumptions);
    setStates(model.states);
    setMarket(model.market);
    setSuggestions(model.suggestions);
    if (aiModel) setAiSettings(aiModel);
    setLastId((current) => current ?? list[0]?.id ?? null);
    return list;
  }

  useEffect(() => {
    let cancelled = false;
    void loadSession()
      .then((next) => {
        if (cancelled) return;
        if (next.mode === "proxy") {
          // Don't send a stored token: Authorization would skip the identity header.
          setToken("");
          setSession("proxy");
          setAuthed(true);
          return;
        }
        setSession("token");
        setAuthed(Boolean(storedToken()));
      })
      .catch(() => {
        if (cancelled) return;
        setSession("token");
        setAuthed(Boolean(storedToken()));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (session === "checking") return;
    if (session === "token" && (!authed || !token)) return;
    let cancelled = false;
    void refresh(session === "proxy" ? "" : token).catch((reason: unknown) => {
      if (cancelled) return;
      if (reason instanceof ApiError && (reason.status === 401 || reason.status === 503)) {
        if (session === "proxy") {
          setError(reason.status === 401 ? { key: "app.sessionExpired" } : failure(reason, "app.loadFailed"));
          return;
        }
        rememberToken("");
        setToken("");
        setAuthed(false);
        setError(failure(reason, "app.loadFailed"));
        return;
      }
      setError(failure(reason, "app.loadFailed"));
    });
    return () => {
      cancelled = true;
    };
  }, [session, authed, token]);

  const visible = useMemo(() => {
    return rows
      .filter((row) => (offer === "all" ? true : row.listing.offer === offer))
      .filter((row) => (status === "all" ? true : row.status === status))
      .slice()
      .sort((left, right) => (right.analysis.score ?? -1) - (left.analysis.score ?? -1));
  }, [rows, offer, status]);

  useEffect(() => {
    // Only a listing that exists: an address can name one that does not.
    if (routeId && rows.some((row) => row.id === routeId)) setLastId(routeId);
  }, [routeId, rows]);
  useEffect(() => {
    // After a removal nothing is kept, so a reload opens the first listing again.
    if (lastId) sessionStorage.setItem(OPEN_KEY, lastId);
    else if (lastId === "") sessionStorage.removeItem(OPEN_KEY);
  }, [lastId]);
  useEffect(() => {
    sessionStorage.setItem(PICKS_KEY, JSON.stringify(picked));
  }, [picked]);

  // An address that names a listing shows that one or none, never another.
  const active = routeId
    ? (rows.find((row) => row.id === routeId) ?? null)
    : lastId === ""
      ? null
      : (rows.find((row) => row.id === lastId) ?? visible[0] ?? null);
  const compared = picked.map((id) => rows.find((row) => row.id === id)).filter((row): row is DeskListing => Boolean(row));

  // The list leaves out the long text, and the land value is looked up on demand. Both come from the detail route,
  // so the row on show loads it once. That covers the first row shown without a click as well.
  const asked = useRef(new Set<string>());
  const showsDetail = screen === "shortlist" || screen === "listing";
  const shownId = showsDetail ? (active?.id ?? null) : null;
  const shownNeedsFull = active?.descriptionFindings == null;
  const shownNeedsLand = active?.bodenrichtwert?.status === "unknown";
  const shownStamp = active?.updatedAt ?? "";
  useEffect(() => {
    if (!shownId || !authed || (!shownNeedsFull && !shownNeedsLand)) return;
    const key = `${shownId}:${shownStamp}`;
    if (asked.current.has(key)) return;
    asked.current.add(key);
    if (shownNeedsLand) {
      setLandPendingId(shownId);
      setLandMissId((current) => (current === shownId ? null : current));
    }
    void loadListing(token, shownId)
      .then((fresh) => {
        setRows((current) => current.map((item) => (item.id === shownId ? fresh : item)));
        if (!shownNeedsLand) return;
        setLandPendingId((current) => (current === shownId ? null : current));
        if (fresh.bodenrichtwert?.status === "unknown") setLandMissId(shownId);
      })
      .catch(() => {
        asked.current.delete(key);
        if (!shownNeedsLand) return;
        setLandPendingId((current) => (current === shownId ? null : current));
        setLandMissId(shownId);
      });
  }, [shownId, shownStamp, shownNeedsFull, shownNeedsLand, authed, token]);

  function open(id: string) {
    navigate({ screen: "listing", id });
  }

  function togglePick(id: string) {
    setPicked((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= 3) return current;
      return [...current, id];
    });
  }

  async function mutate(id: string, body: ListingPatch) {
    const updated = await saveListing(token, id, body);
    setRows((current) => current.map((row) => (row.id === id ? updated : row)));
  }

  if (session === "checking") {
    return (
      <main className="gate">
        <p className="mark">{t("app.name")}</p>
        <p className="lede">{t("gate.opening")}</p>
      </main>
    );
  }

  if (!authed) {
    return (
      <main className="gate">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const next = String(data.get("token") ?? "").trim();
            if (!next) return;
            rememberToken(next);
            setToken(next);
            setError(null);
            setAuthed(true);
          }}
        >
          <p className="mark">{t("app.name")}</p>
          <h1>{t("gate.title")}</h1>
          <p className="lede">{t("gate.lede")}</p>
          <label>
            {t("gate.token")}
            <input name="token" type="password" autoComplete="current-password" />
          </label>
          {failed ? <p className="error">{say(failed)}</p> : null}
          <div className="row-actions" style={{ marginTop: 14 }}>
            <button className="primary" type="submit">{t("gate.open")}</button>
          </div>
        </form>
      </main>
    );
  }

  function lock() {
    rememberToken("");
    setToken("");
    setAuthed(false);
  }

  // The list and its map share the screen; every other screen stands alone.
  const listed = showsDetail || screen === "map";

  const desk = (
    <Shell screen={screen} bars={failed ? <p className="error desk-error">{say(failed)}</p> : null}>
      <div className={listed ? (screen === "shortlist" ? "shell" : "shell reading") : "shell single"}>
        {listed ? (
          <aside className="rail">
            <div className="brand">
              <h1 className="mark">{t("nav.shortlist")}</h1>
              <a className="map-link" href={formatRoute({ screen: "map" })}>
                {t("nav.map")}
              </a>
            </div>
            <p className="meta">{rows.length === 0 ? t("app.noSaved") : t("app.savedCount", { count: rows.length })}</p>
            <div className="filters" role="group" aria-label={t("app.offerFilter")}>
              {(["all", "buy", "rent"] as const).map((item) => (
                <button key={item} className="chip" type="button" aria-pressed={offer === item} onClick={() => setOffer(item)}>
                  {item === "all" ? t("app.all") : item === "buy" ? t("offer.buy") : t("offer.rent")}
                </button>
              ))}
            </div>
            <div className="filters">
              {["all", ...STATUSES].map((item) => (
                <button key={item} className="chip" type="button" aria-pressed={status === item} onClick={() => setStatus(item)}>
                  {item === "all" ? t("app.anyStatus") : statusLabel(item)}
                </button>
              ))}
            </div>
            <div className="list">
              {visible.length === 0 ? <p className="meta">{t("app.nothingInFilter")}</p> : null}
              {visible.map((row) => (
                <div className="pick" key={row.id}>
                  <input
                    type="checkbox"
                    aria-label={t("app.compareListing", { title: row.listing.title })}
                    checked={picked.includes(row.id)}
                    onChange={() => togglePick(row.id)}
                  />
                  <button type="button" className={row.id === active?.id ? "item on" : "item"} onClick={() => open(row.id)}>
                    {row.coverUrl ? <StoredImage className="thumb" copyPath={row.coverCopyPath} url={row.coverUrl} alt="" /> : null}
                    <strong>{row.listing.title}</strong>
                    <span>{row.analysis.score ?? (row.listing.offer === "rent" ? t("offer.rent") : "—")}</span>
                    <small>
                      {[row.listing.city, row.listing.offer === "buy" ? t("offer.buy") : t("offer.rent")].filter(Boolean).join(" · ")}
                    </small>
                    <small>{eur(row.listing.priceEur)}</small>
                    <PriceMove row={row} />
                  </button>
                </div>
              ))}
            </div>
          </aside>
        ) : null}
        <main className="main">
          {screen === "assumptions" && assumptions && market && suggestions ? (
            <AssumptionsForm
              // Keyed on the values, not on the whole row: a market refresh that moves no value
              // must not remount the form, or the owner loses the draft and the notice they just
              // earned.
              key={settingsKey(assumptions)}
              initial={assumptions}
              states={states}
              market={market}
              suggestions={suggestions}
              onSave={async (next, options) => {
                const saved = await saveAssumptions(token, next, options);
                setAssumptions(saved.assumptions);
                setMarket(saved.market);
                setSuggestions(saved.suggestions);
                const list = await refresh(token);
                // The last one opened may be gone by now, removed here or on another device.
                navigate(lastId && list.some((row) => row.id === lastId) ? { screen: "listing", id: lastId } : { screen: "shortlist" });
              }}
              onRefresh={async () => {
                const refreshed = await refreshMarketRates(token);
                setAssumptions(refreshed.assumptions);
                setMarket(refreshed.market);
                setSuggestions(refreshed.suggestions);
              }}
            />
          ) : null}
          {screen === "settings" ? (
            <div className="settings-links">
              {/* Below 1200 px the navigation has no entry for the assumptions. */}
              <a href={formatRoute({ screen: "assumptions" })}>{t("nav.assumptions")}</a>
              {session === "token" ? (
                <button type="button" className="quiet" onClick={lock}>
                  {t("app.lock")}
                </button>
              ) : null}
            </div>
          ) : null}
          {screen === "settings" && aiSettings ? (
            <AiSettingsForm
              key={JSON.stringify(aiSettings)}
              initial={aiSettings}
              onLoadModels={discoverModels}
              onSave={async (next) => {
                const saved = await saveAiSettings(token, next);
                setAiSettings(saved);
                await refresh(token);
                return saved;
              }}
              onTest={(override) => testAiConnection(token, override)}
            />
          ) : null}
          {screen === "ask" ? (
            <ChatPanel
              token={token}
              active={active}
              aiConfigured={Boolean(aiSettings?.configured)}
              onOpenAiSettings={() => navigate({ screen: "settings" })}
            />
          ) : null}
          {screen === "compare" && compared.length >= 2 ? <Compare rows={compared} /> : null}
          {screen === "compare" && loaded && compared.length < 2 ? (
            <section className="empty">
              <h2 className="mark">{t("compare.title")}</h2>
              <p className="lede">{t("compare.pickTwo")}</p>
              <a href={formatRoute({ screen: "shortlist" })}>{t("nav.shortlist")}</a>
            </section>
          ) : null}
          {screen === "map" ? (
            <Suspense fallback={<p className="meta">{t("app.loadingMap")}</p>}>
              <ListingMap
                rows={visible}
                onOpen={open}
                onMove={async (id, latitude, longitude) => {
                  try {
                    await mutate(id, { latitude, longitude });
                  } catch (reason: unknown) {
                    setError(failure(reason, "app.movePinFailed"));
                    throw reason;
                  }
                }}
              />
            </Suspense>
          ) : null}
          {showsDetail && active ? (
            <Detail
              key={active.id}
              row={active}
              states={states}
              onBack={() => navigate({ screen: "shortlist" })}
              onStatus={(next) => void mutate(active.id, { status: next })}
              onNotes={(notes) => void mutate(active.id, { notes })}
              onCorrect={async (correction) => {
                try {
                  await mutate(active.id, correction);
                  setError(null);
                } catch (reason: unknown) {
                  setError(failure(reason, "app.correctionFailed"));
                  throw reason;
                }
              }}
              onRemove={async () => {
                const id = active.id;
                try {
                  await removeListing(token, id);
                  setRows((current) => current.filter((row) => row.id !== id));
                  setPicked((current) => current.filter((item) => item !== id));
                  setLastId("");
                  // Back must not return to the address of a removed listing.
                  navigate({ screen: "shortlist" }, { replace: true });
                  setError(null);
                } catch (reason: unknown) {
                  setError(failure(reason, "app.removeFailed"));
                  throw reason;
                }
              }}
              onClearPoint={() => void mutate(active.id, { clearPoint: true })}
              landPending={landPendingId === active.id && active.bodenrichtwert?.status === "unknown"}
              landMiss={landMissId === active.id && active.bodenrichtwert?.status === "unknown"}
              aiConfigured={Boolean(aiSettings?.configured)}
              onExtractAi={async () => {
                const updated = await extractListingWithAi(token, active.id);
                setRows((current) => current.map((row) => (row.id === active.id ? updated : row)));
              }}
              onLoadInquiry={(useLlm) => loadListingInquiry(token, active.id, useLlm)}
            />
          ) : null}
          {showsDetail && !active && (loaded || !routeId) ? (
            !routeId && rows.length === 0 ? (
              <section className="empty">
                <h2 className="mark">{t("app.emptyTitle")}</h2>
                <p className="lede">{t("app.emptyText")}</p>
              </section>
            ) : (
              <section className="empty">
                <h2 className="mark">{routeId ? t("app.unknownTitle") : t("app.removedTitle")}</h2>
                <p className="lede">{routeId ? t("app.unknownText") : t("app.removedText")}</p>
              </section>
            )
          ) : null}
        </main>
      </div>
    </Shell>
  );
  // The same token the API calls send: none behind a sign-in proxy.
  return <DeskToken.Provider value={session === "proxy" ? "" : token}>{desk}</DeskToken.Provider>;
}
