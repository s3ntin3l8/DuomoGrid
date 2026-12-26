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
  loadPeople,
  loadPlaces,
  loadRentIndexes,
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
  type PeopleResponse,
  type Place,
  type RentIndex,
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
import { Compare, MAX_COMPARED } from "./Compare";
import { CalendarFeed } from "./CalendarFeed";
import { GateChecking, GateExpired, GateToken, GateUnset } from "./Gate";
import { ListingPage } from "./listing/ListingPage";
import { withFiles, type FileChange } from "./fileChanges";
import { useNumberStyle } from "./format";
import { failure, say, t, useLanguage, type Message } from "./i18n";
import { shownScore } from "./mapModel";
import { PeopleSettings, PersonBar } from "./People";
import { DeskPlaces } from "./places";
import { PlacesSettings } from "./PlacesSettings";
import { RentIndexSettings } from "./RentIndexSettings";
import { formatRoute, useRoute } from "./route";
import { isUnreachable, resetReachability, useUnreachable } from "./reachability";
import { Settings } from "./Settings";
import { Shell } from "./Shell";
import { createPinSaver, type Point } from "./points";
import { Shortlist, type OfferFilter, type StatusTab } from "./Shortlist";
import { ListingSkeleton } from "./Skeleton";
import { Unreachable } from "./Unreachable";
import { Upcoming } from "./Upcoming";
import { useEventDesk } from "./useEventDesk";
import { DeskToken } from "./StoredImage";
import { useSaveToast } from "./ui/Toast";
import { useNearby } from "./useNearby";
import { useTravelTimes } from "./useTravelTimes";
import { useWide } from "./useWide";

/** Kept for the tab, so the picks and the open listing survive a reload. */
const PICKS_KEY = "duomo.picks";
const OPEN_KEY = "duomo.open";

function storedPicks(): string[] {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(PICKS_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, MAX_COMPARED) : [];
  } catch {
    return [];
  }
}

/** One array, so the map does not redraw its squares on every render before the places are read. */
const NO_PLACES: Place[] = [];

type Session = "checking" | "token" | "proxy";

/** The guard's answer on a server without `INGEST_TOKEN`. Any other 503 is a server that is not answering. */
const UNSET_MESSAGE = "Ingest token is not configured.";

export function App() {
  // Renders the whole desk again when the language or the way figures are written changes.
  useLanguage();
  useNumberStyle();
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
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  /** A typed token is being tried, so the gate stays until the server has answered. */
  const [submitting, setSubmitting] = useState(false);
  const [refused, setRefused] = useState(false);
  /** What was typed at the gate, until the server takes it. The gate can unmount before it answers 401. */
  const [typed, setTyped] = useState("");
  const [blocked, setBlocked] = useState<"expired" | "unset" | null>(null);
  const [retrying, setRetrying] = useState(false);
  const unreachable = useUnreachable();
  useEffect(() => resetReachability, []);
  const { route, navigate } = useRoute();
  const { screen } = route;
  // The listing whose point is being placed on the map.
  const [placingId, setPlacingId] = useState<string | null>(null);
  const wide = useWide();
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
  const [people, setPeople] = useState<PeopleResponse | null>(null);
  // Closing the question lasts until the desk is loaded again.
  const [personAsked, setPersonAsked] = useState(false);
  const peopleRead = useRef(0);
  // `null` until read, so the settings card never offers to write over a list it has not seen.
  const [places, setPlaces] = useState<Place[] | null>(null);
  const placesRead = useRef(0);
  // `null` until read, as the places are.
  const [rentIndexes, setRentIndexes] = useState<RentIndex[] | null>(null);
  const rentIndexesRead = useRef(0);

  /** The owner's Mietspiegel tables, read on their own like the places. A later read wins. */
  async function reloadRentIndexes(nextToken: string) {
    const read = ++rentIndexesRead.current;
    let next: RentIndex[] | null = null;
    try {
      next = await loadRentIndexes(nextToken);
    } catch {
      /* The settings card and the features of a listing stay away until a later read works. */
    }
    if (read === rentIndexesRead.current && Array.isArray(next)) setRentIndexes(next);
  }

  /** The household's places, read on their own like the people. A later read wins. */
  async function reloadPlaces(nextToken: string) {
    const read = ++placesRead.current;
    let next: Place[] | null = null;
    try {
      next = (await loadPlaces(nextToken)).places;
    } catch {
      /* Distances and the settings card stay away until a later read works. */
    }
    if (read === placesRead.current && Array.isArray(next)) setPlaces(next);
  }

  /** The household, read on its own: without it the desk works as before. A later read wins. */
  async function reloadPeople(nextToken: string) {
    const read = ++peopleRead.current;
    let next: PeopleResponse | null = null;
    try {
      next = await loadPeople(nextToken);
    } catch {
      /* The question and the settings card stay away until a later read works. */
    }
    if (read === peopleRead.current && next && Array.isArray(next.people)) setPeople(next);
  }

  async function refresh(nextToken: string) {
    void reloadPeople(nextToken);
    void reloadPlaces(nextToken);
    void reloadRentIndexes(nextToken);
    const [list, model, aiModel] = await Promise.all([
      loadListings(nextToken),
      loadAssumptions(nextToken),
      Promise.resolve(loadAiSettings?.(nextToken)).catch(() => null),
    ]);
    // The list is light again, so rows must ask for their detail again.
    asked.current.clear();
    setRows(list);
    setTyped("");
    setLoaded(true);
    setLoadedAt(new Date());
    // A pick whose listing is gone would still take one of the places.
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
    setLoadedAt(new Date());
    setPicked((current) => current.filter((id) => list.some((row) => row.id === id)));
  }

  /** A read that failed. A server that is not answering is the banner's to say. */
  function loadFailed(reason: unknown) {
    if (!isUnreachable()) setError(failure(reason, "app.loadFailed"));
  }

  /** Reads the desk and decides which gate card a refusal belongs to. */
  async function load(isCancelled: () => boolean = () => false) {
    try {
      await refresh(session === "proxy" ? "" : token);
      if (isCancelled()) return;
      setError(null);
      setBlocked(null);
    } catch (reason: unknown) {
      if (isCancelled()) return;
      const status = reason instanceof ApiError ? reason.status : null;
      if (status === 503 && (reason as ApiError).message === UNSET_MESSAGE) setBlocked("unset");
      else if (status === 401 && session === "proxy") setBlocked("expired");
      else if (status === 401) {
        rememberToken("");
        setToken("");
        setAuthed(false);
        setRefused(true);
        setBlocked(null);
      } else {
        setBlocked(null);
        loadFailed(reason);
      }
    }
    setSubmitting(false);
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
    void load(() => cancelled);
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

  // The card writes the whole list, so it starts from what another device may have changed.
  useEffect(() => {
    if (screen === "settings" && loaded) void reloadPlaces(token);
  }, [screen]);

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
  // Placing ends when the map goes out of view. It depends on the screen and width alone, so starting does not end it.
  useEffect(() => {
    if (screen !== "map" && !(wide && screen === "shortlist")) setPlacingId(null);
  }, [screen, wide]);

  const cancelPlacing = useCallback(() => setPlacingId(null), []);
  const placing = rows.find((row) => row.id === placingId) ?? null;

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

  // A trial on the comparison runs `analyze()` on what only the detail response carries.
  const unread = screen === "compare" ? compared.filter((row) => row.listing.offer === "buy" && !row.analysisInputs) : [];
  const unreadStamps = unread.map((row) => `${row.id}:${row.updatedAt}`).join(" ");
  useEffect(() => {
    if (!authed) return;
    for (const { id, updatedAt } of unread) {
      const key = `compare:${id}:${updatedAt}`;
      if (asked.current.has(key)) continue;
      asked.current.add(key);
      const missed: FileChange[] = [];
      const reads = reading.current.get(id) ?? new Set();
      reading.current.set(id, reads.add(missed));
      void loadListing(token, id)
        .then((answer) => {
          const fresh = missed.reduce(withFiles, answer);
          setRows((current) => current.map((item) => (item.id === id && fresh.id === id ? fresh : item)));
        })
        // The column keeps the list's figures, and the next visit asks again.
        .catch(() => asked.current.delete(key))
        .finally(() => reads.delete(missed));
    }
  }, [unreadStamps, authed, token]);

  useNearby(showsDetail && authed ? active : null, token, setRows);
  useTravelTimes(showsDetail && authed ? active : null, token, setRows);

  function open(id: string) {
    navigate({ screen: "listing", id });
  }

  function togglePick(id: string) {
    setPicked((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= MAX_COMPARED) return current;
      return [...current, id];
    });
  }

  /** The calculator's figures become the assumptions, and every listing is read again. */
  async function keepAssumptions(next: Assumptions) {
    const saved = await saveAssumptions(token, next);
    setAssumptions(saved.assumptions);
    setMarket(saved.market);
    setSuggestions(saved.suggestions);
    // The save worked, so a list that cannot be read is not a failed save.
    try {
      await reloadList();
      return true;
    } catch (reason: unknown) {
      loadFailed(reason);
      return false;
    }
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

  function retry() {
    setRetrying(true);
    void load().finally(() => setRetrying(false));
  }

  /** Widens the filters that would keep a listing off the map. */
  function reveal(id: string) {
    const row = rows.find((item) => item.id === id);
    if (!row) return;
    if (offer !== "all" && row.listing.offer !== offer) setOffer("all");
    if (status !== "all" && row.status !== status) setStatus("all");
  }

  function place(id: string) {
    reveal(id);
    setPlacingId(id);
    navigate({ screen: "map" });
  }

  async function setPoint(id: string, latitude: number, longitude: number) {
    try {
      await mutate(id, { latitude, longitude });
    } catch (reason: unknown) {
      toast.failed();
      throw reason;
    }
    // Only this one: another listing may have been started while the save ran.
    setPlacingId((current) => (current === id ? null : current));
    reveal(id);
    const undo = () => void mutate(id, { clearPoint: true }).then(() => toast.saved(), () => toast.failed({ retry: undo }));
    toast.saved({ undo });
  }

  if (session === "checking") return <GateChecking />;
  if (blocked === "expired") return <GateExpired />;
  if (blocked === "unset") return <GateUnset busy={retrying} onCheck={retry} />;

  if (!authed || submitting) {
    return (
      <GateToken
        error={refused ? { key: "gate.refused" } : null}
        typed={typed}
        busy={submitting}
        onOpen={(next) => {
          setTyped(next);
          rememberToken(next);
          setRefused(false);
          setError(null);
          setSubmitting(true);
          setToken(next);
          setAuthed(true);
        }}
      />
    );
  }

  function lock() {
    rememberToken("");
    setTyped("");
    setToken("");
    setAuthed(false);
  }

  const loading = !loaded && !failed && !unreachable;

  // The list and its map are one screen; on a phone the map has its own address.
  const listed = screen === "shortlist" || screen === "map";
  const backToList = <a href={formatRoute({ screen: "shortlist" })}>{t("nav.shortlist")}</a>;

  const desk = (
    <Shell
      screen={screen}
      bars={
        <>
          {unreachable ? <Unreachable loadedAt={loadedAt} busy={retrying} onRetry={retry} /> : null}
          {failed ? <p className="error desk-error">{say(failed)}</p> : null}
        </>
      }
    >
      {listed ? (
        <Shortlist
          mapRoute={screen === "map"}
          loaded={loaded}
          loading={loading}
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
          placing={placing}
          onPlace={place}
          onCancelPlacing={cancelPlacing}
          onSetPoint={setPoint}
          question={
            people && people.me === null && !personAsked ? (
              <PersonBar token={token} people={people.people} onChanged={() => reloadPeople(token)} onDismiss={() => setPersonAsked(true)} />
            ) : null
          }
        />
      ) : (
        <main className="main">
          {screen === "assumptions" && assumptions && market && suggestions ? (
            <AssumptionsForm
              section={route.section}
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
                void reloadList().catch(loadFailed);
                return saved.assumptions;
              }}
              onRefresh={async () => {
                const refreshed = await refreshMarketRates(token);
                setAssumptions(refreshed.assumptions);
                setMarket(refreshed.market);
                setSuggestions(refreshed.suggestions);
                void reloadList().catch(loadFailed);
              }}
            />
          ) : null}
          {screen === "settings" ? (
            <Settings
              section={route.section}
              session={session === "proxy" ? "proxy" : "token"}
              onForgetToken={lock}
              people={people ? <PeopleSettings token={token} data={people} onChanged={() => reloadPeople(token)} /> : null}
              calendar={<CalendarFeed token={token} />}
              places={
                places ? (
                  <PlacesSettings
                    token={token}
                    places={places}
                    onChanged={async () => {
                      await reloadPlaces(token);
                      // The rows carry the distances. The save worked, so a list that cannot be read is not a failed save.
                      void reloadList().catch(loadFailed);
                    }}
                  />
                ) : null
              }
              rentIndexes={
                rentIndexes ? (
                  <RentIndexSettings
                    token={token}
                    indexes={rentIndexes}
                    onChanged={async () => {
                      await reloadRentIndexes(token);
                      // Estimates follow the indexes. The save worked, so a list that cannot be read is not a failed save.
                      void reloadList().catch(loadFailed);
                    }}
                  />
                ) : null
              }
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
                      void refresh(token).catch(loadFailed);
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
          {screen === "compare" && compared.length >= 2 ? (
            <Compare rows={compared} saved={rows} assumptions={assumptions} onAdd={togglePick} onRemove={togglePick} />
          ) : null}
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
              onAssumptions={keepAssumptions}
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
              onPlace={() => place(active.id)}
              landPending={landPendingId === active.id && active.bodenrichtwert?.status === "unknown"}
              landMiss={landMissId === active.id && active.bodenrichtwert?.status === "unknown"}
              aiConfigured={Boolean(aiSettings?.configured)}
              onExtractAi={async () => {
                const updated = await extractListingWithAi(token, active.id);
                setRows((current) => current.map((row) => (row.id === active.id ? updated : row)));
              }}
              rentIndexes={rentIndexes ?? []}
              onLoadInquiry={(useLlm) => loadListingInquiry(token, active.id, useLlm)}
              onFiles={(change) => changeFiles(active.id, change)}
            />
          ) : null}
          {showsDetail && !active && loading ? <ListingSkeleton /> : null}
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
  return (
    <DeskToken.Provider value={session === "proxy" ? "" : token}>
      <DeskPlaces.Provider value={places ?? NO_PLACES}>{desk}</DeskPlaces.Provider>
    </DeskToken.Provider>
  );
}
