import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  addChecklistItem,
  loadChecklist,
  patchChecklistItem,
  putChecklistItem,
  removeChecklistItem,
} from "./api";
import { AiSettingsForm } from "./AiSettings";
import { AssumptionsForm } from "./Assumptions";
import { useLastVisit } from "./ChangesButton";
import { ChatPanel } from "./Chat";
import { Compare } from "./Compare";
import { ListingPage } from "./listing/ListingPage";
import { withFiles, type FileChange } from "./fileChanges";
import { failure, say, t, useLanguage, type Message } from "./i18n";
import { shownScore } from "./mapModel";
import { formatRoute, useRoute } from "./route";
import { Settings } from "./Settings";
import { Shell } from "./Shell";
import { createPinSaver, type Point } from "./points";
import { Shortlist, type OfferFilter, type StatusTab } from "./Shortlist";
import { Upcoming } from "./Upcoming";
import { useEventDesk } from "./useEventDesk";
import { DeskToken } from "./StoredImage";
import { useSaveToast } from "./ui/Toast";
import { useNearby } from "./useNearby";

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
  const [status, setStatus] = useState<StatusTab>("open");
  // The listing last opened, for the screens whose address names none. "" after a removal.
  const [lastId, setLastId] = useState<string | null>(() => sessionStorage.getItem(OPEN_KEY));
  const [picked, setPicked] = useState<string[]>(storedPicks);
  const [loaded, setLoaded] = useState(false);
  const { route, navigate } = useRoute();
  const { screen } = route;
  const routeId = screen === "listing" ? (route.id ?? null) : null;
  const [landPendingId, setLandPendingId] = useState<string | null>(null);
  const [landMissId, setLandMissId] = useState<string | null>(null);
  const model = assumptions && suggestions ? { assumptions, suggestions } : null;
  const lastVisit = useLastVisit(model, loaded && model != null);
  const toast = useSaveToast();
  // One saver a pin, so two pins never roll each other back.
  const pins = useRef(new Map<string, ReturnType<typeof createPinSaver>>());
  const listRead = useRef(0);
  const { upcoming, upcomingFailed, loadUpcoming, actions: eventActions } = useEventDesk(token, setRows);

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
    void loadUpcoming(nextToken);
    return list;
  }

  /** The list again after the assumptions changed, so every score is current. A later read wins. */
  async function reloadList() {
    const read = ++listRead.current;
    const list = await loadListings(token);
    if (read !== listRead.current) return;
    asked.current.clear();
    setRows(list);
    setPicked((current) => current.filter((id) => list.some((row) => row.id === id)));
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

  /** The buy or rent filter, best score first. The status tabs count these. */
  const offered = useMemo(() => {
    return rows
      .filter((row) => (offer === "all" ? true : row.listing.offer === offer))
      .sort((left, right) => (shownScore(right) ?? -1) - (shownScore(left) ?? -1));
  }, [rows, offer]);
  const visible = useMemo(() => offered.filter((row) => status === "all" || row.status === status), [offered, status]);

  // Read again on opening the screen: a viewing may have been added on another device.
  useEffect(() => {
    if (screen === "upcoming" && loaded) void loadUpcoming(token);
  }, [screen]);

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
  // File changes made while a detail read is on its way. Its answer may be older than they are.
  const reading = useRef(new Map<string, Set<FileChange[]>>());
  const showsDetail = screen === "listing";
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
    const missed: FileChange[] = [];
    const reads = reading.current.get(shownId) ?? new Set();
    reading.current.set(shownId, reads.add(missed));
    void loadListing(token, shownId)
      .then((answer) => {
        const fresh = missed.reduce(withFiles, answer);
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
      })
      .finally(() => reads.delete(missed));
  }, [shownId, shownStamp, shownNeedsFull, shownNeedsLand, authed, token]);

  useNearby(showsDetail && authed ? active : null, token, setRows);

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

  function changeFiles(id: string, change: FileChange) {
    reading.current.get(id)?.forEach((missed) => missed.push(change));
    setRows((current) => current.map((row) => (row.id === id ? withFiles(row, change) : row)));
  }

  function movePin(id: string, latitude: number, longitude: number) {
    const listing = rows.find((row) => row.id === id)?.listing;
    if (!listing || listing.latitude == null || listing.longitude == null) return;
    const from: Point = { latitude: listing.latitude, longitude: listing.longitude, approximate: listing.locationPrecision === "approximate" };
    let saver = pins.current.get(id);
    if (!saver) {
      saver = createPinSaver(from, (point) => mutate(id, point), (point) => {
        setRows((current) => current.map((row) => (row.id === id ? { ...row, listing: { ...row.listing, ...point } } : row)));
      }, toast);
      pins.current.set(id, saver);
    }
    saver.reset(from);
    saver.change({ latitude, longitude, approximate: false });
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

  // The list and its map are one screen; on a phone the map has its own address.
  const listed = screen === "shortlist" || screen === "map";
  const backToList = <a href={formatRoute({ screen: "shortlist" })}>{t("nav.shortlist")}</a>;

  const desk = (
    <Shell screen={screen} bars={failed ? <p className="error desk-error">{say(failed)}</p> : null}>
      {listed ? (
        <Shortlist
          mapRoute={screen === "map"}
          loaded={loaded}
          removed={lastId === ""}
          total={rows.length}
          rows={rows}
          model={model}
          lastVisit={lastVisit}
          offered={offered}
          visible={visible}
          offer={offer}
          onOffer={setOffer}
          status={status}
          onStatus={setStatus}
          picked={picked}
          onPick={togglePick}
          onClearPicks={() => setPicked([])}
          onOpen={open}
          onMove={movePin}
          upcoming={upcoming?.length ?? null}
        />
      ) : (
        <main className="main">
          {screen === "assumptions" && assumptions && market && suggestions ? (
            <AssumptionsForm
              initial={assumptions}
              states={states}
              market={market}
              suggestions={suggestions}
              onSave={async (next, options) => {
                const saved = await saveAssumptions(token, next, options);
                setAssumptions(saved.assumptions);
                setMarket(saved.market);
                setSuggestions(saved.suggestions);
                // The save worked, so a list that cannot be read is not a failed save.
                void reloadList().catch((reason: unknown) => setError(failure(reason, "app.loadFailed")));
                return saved.assumptions;
              }}
              onRefresh={async () => {
                const refreshed = await refreshMarketRates(token);
                setAssumptions(refreshed.assumptions);
                setMarket(refreshed.market);
                setSuggestions(refreshed.suggestions);
                void reloadList().catch((reason: unknown) => setError(failure(reason, "app.loadFailed")));
              }}
            />
          ) : null}
          {screen === "settings" ? (
            <Settings
              section={route.section}
              session={session === "proxy" ? "proxy" : "token"}
              onForgetToken={lock}
              model={
                aiSettings ? (
                  <AiSettingsForm
                    key={JSON.stringify(aiSettings)}
                    initial={aiSettings}
                    onLoadModels={discoverModels}
                    onSave={async (next) => {
                      const saved = await saveAiSettings(token, next);
                      setAiSettings(saved);
                      // The save worked, so a desk that cannot be read is not a failed save.
                      void refresh(token).catch((reason: unknown) => setError(failure(reason, "app.loadFailed")));
                      return saved;
                    }}
                    onTest={(override) => testAiConnection(token, override)}
                  />
                ) : null
              }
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
          {screen === "upcoming" ? <Upcoming events={upcoming} failed={upcomingFailed} /> : null}
          {screen === "compare" && compared.length >= 2 ? <Compare rows={compared} /> : null}
          {screen === "compare" && loaded && compared.length < 2 ? (
            <section className="empty">
              <h2 className="mark">{t("compare.title")}</h2>
              <p className="lede">{t("compare.pickTwo")}</p>
              <a href={formatRoute({ screen: "shortlist" })}>{t("nav.shortlist")}</a>
            </section>
          ) : null}
          {showsDetail && active ? (
            <ListingPage
              key={active.id}
              row={active}
              states={states}
              tab={route.tab}
              // Changing tabs replaces the address, so back still leaves the listing in one step.
              onTab={(tab) => navigate({ screen: "listing", id: active.id, tab }, { replace: true })}
              budgetEur={assumptions?.monthlyBudgetEur ?? null}
              onAsk={() => navigate({ screen: "ask" })}
              onBack={() => navigate({ screen: "shortlist" })}
              assumptions={assumptions}
              onDetails={(body) => mutate(active.id, body)}
              onStatus={(next) => mutate(active.id, { status: next })}
              onNotes={(notes) => mutate(active.id, { notes })}
              onCorrect={(correction) => mutate(active.id, correction)}
              onRemove={async () => {
                const id = active.id;
                try {
                  await removeListing(token, id);
                  setRows((current) => current.filter((row) => row.id !== id));
                  setPicked((current) => current.filter((item) => item !== id));
                  setLastId("");
                  void loadUpcoming(token);
                  // Back must not return to the address of a removed listing.
                  navigate({ screen: "shortlist" }, { replace: true });
                  setError(null);
                } catch (reason: unknown) {
                  setError(failure(reason, "app.removeFailed"));
                  throw reason;
                }
              }}
              events={eventActions(active.id)}
              checklist={{
                load: async () => (await loadChecklist(token, active.id)).items,
                put: (key, body) => putChecklistItem(token, active.id, key, body),
                add: (text) => addChecklistItem(token, active.id, text),
                patch: (itemId, body) => patchChecklistItem(token, active.id, itemId, body),
                remove: (itemId) => removeChecklistItem(token, active.id, itemId),
              }}
              onClearPoint={() => mutate(active.id, { clearPoint: true })}
              onSetPoint={(latitude, longitude) => mutate(active.id, { latitude, longitude })}
              landPending={landPendingId === active.id && active.bodenrichtwert?.status === "unknown"}
              landMiss={landMissId === active.id && active.bodenrichtwert?.status === "unknown"}
              aiConfigured={Boolean(aiSettings?.configured)}
              onExtractAi={async () => {
                const updated = await extractListingWithAi(token, active.id);
                setRows((current) => current.map((row) => (row.id === active.id ? updated : row)));
              }}
              onLoadInquiry={(useLlm) => loadListingInquiry(token, active.id, useLlm)}
              onFiles={(change) => changeFiles(active.id, change)}
            />
          ) : null}
          {showsDetail && !active && loaded ? (
            <section className="empty">
              <h2 className="mark">{t("app.unknownTitle")}</h2>
              <p className="lede">{t("app.unknownText")}</p>
              {backToList}
            </section>
          ) : null}
        </main>
      )}
    </Shell>
  );
  // The same token the API calls send: none behind a sign-in proxy.
  return <DeskToken.Provider value={session === "proxy" ? "" : token}>{desk}</DeskToken.Provider>;
}
