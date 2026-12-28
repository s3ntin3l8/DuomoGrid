import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type SetStateAction } from "react";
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
  linkDuplicate,
  dismissDuplicate,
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
  createListing,
  type NewListing,
  loadChecklist,
  patchChecklist,
  patchChecklistItem,
  putChecklistItem,
  removeChecklistItem,
} from "./api";
import { AiSettingsForm } from "./AiSettings";
import { AssumptionsForm } from "./Assumptions";
import { AssumptionsLayout } from "./assumptions/Layout";
import { AssumptionSets } from "./assumptions/Sets";
import { useLastVisit } from "./ChangesButton";
import { AskPanel } from "./AskPanel";
import { History } from "./History";
import { ChatHeading, ChatPanel, scopeFor, useConversation, type ScopeKind } from "./Chat";
import { DeskProposals } from "./ChatProposal";
import { AssumptionsSections } from "./AssumptionsSkeleton";
import { Compare, CompareSkeleton, MAX_COMPARED } from "./Compare";
import { CalendarFeed } from "./CalendarFeed";
import { GateChecking, GateExpired, GateToken, GateUnset } from "./Gate";
import { ListingPage } from "./listing/ListingPage";
import { withFiles, type FileChange } from "./fileChanges";
import { useEventOrder } from "./eventOrder";
import { DeskHousehold, useOpinionWrites, withPendingRatings, type Queue, type RowChange } from "./opinions";
import { opinionsOf, stampsOf } from "./opinionRevisions";
import { useReturnReload } from "./returnReload";
import { useNumberStyle } from "./format";
import { applyFilters, loadFilters, revealing, saveFilters, type ListFilters, type Voters } from "./filters";
import { failure, say, t, useLanguage, type Message, type MessageKey } from "./i18n";
import { PeopleSettings, PersonBar, PersonChoice } from "./People";
import { DeskPlaces } from "./places";
import { Introduction, useIntroduction } from "./Introduction";
import { inApp, sendToApp } from "./nativeApp";
import { PlacesSettings } from "./PlacesSettings";
import { RentIndexSettings } from "./RentIndexSettings";
import { formatRoute, useRoute } from "./route";
import { isUnreachable, resetReachability, useUnreachable } from "./reachability";
import { Settings } from "./Settings";
import { Shell } from "./Shell";
import { createPinSaver, type Point } from "./points";
import { Shortlist } from "./Shortlist";
import { FieldsSkeleton, ListingSkeleton } from "./Skeleton";
import { Dialog } from "./ui/Dialog";
import { failed, LoadState, type Failure, type Load } from "./ui/LoadState";
import { Unreachable } from "./Unreachable";
import { Upcoming } from "./Upcoming";
import { useEventDesk } from "./useEventDesk";
import { offerActions } from "./offerActions";
import { DeskToken } from "./StoredImage";
import { ThisPhone } from "./ThisPhone";
import { closeInAddress, openInAddress } from "./ui/backToClose";
import { useSaveToast } from "./ui/Toast";
import { useBroadband } from "./useBroadband";
import { useFlood } from "./useFlood";
import { useHeritage } from "./useHeritage";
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

/** What the desk reads beside the listings and assumptions. */
type Part = "people" | "places" | "rentIndexes" | "ai";

type Session = "checking" | "token" | "proxy";

/** The guard's answer on a server without `INGEST_TOKEN`. Any other 503 is a server that is not answering. */
const UNSET_MESSAGE = "Ingest token is not configured.";

/** A pick whose listing is gone, or is linked to another one, would still take one of the places. */
function keptPicks(picked: string[], list: DeskListing[]): string[] {
  return picked.filter((id) => list.some((row) => row.id === id && !row.duplicateOf));
}

export function App() {
  // Renders the whole desk again when the language or the way figures are written changes.
  useLanguage();
  useNumberStyle();
  const [token, setToken] = useState(storedToken);
  const [authed, setAuthed] = useState(Boolean(storedToken()));
  const [session, setSession] = useState<Session>("checking");
  // As the server has them. `rows`, further down, is what is shown.
  const [stored, setRows] = useState<DeskListing[]>([]);
  const [assumptions, setAssumptions] = useState<Assumptions | null>(null);
  const [market, setMarket] = useState<MarketSnapshot | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const discoverModels = useCallback((body: AiSettingsUpdate) => loadAiModels(token, body), [token]);
  const [aiSettings, setAiSettings] = useState<AiSettingsPublic | null>(null);
  const [states, setStates] = useState<StateOption[]>([]);
  const [loadError, setError] = useState<Message | null>(null);
  const [filters, setFilters] = useState<ListFilters>(loadFilters);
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
  /** Why the first read of the desk failed. */
  const [deskFailure, setDeskFailure] = useState<Failure | null>(null);
  /** The parts of the settings that are read on their own, and how their latest read failed. */
  const [partFailures, setPartFailures] = useState<Partial<Record<Part, Failure>>>({});
  const partFailed = (part: Part, failure: Failure | null) => setPartFailures((held) => ({ ...held, [part]: failure ?? undefined }));
  const aiRead = useRef(0);
  // The listings whose detail read failed, and a count that asks again.
  const [detailFailed, setDetailFailed] = useState<Record<string, boolean>>({});
  const [detailAttempt, setDetailAttempt] = useState(0);
  // How the latest read of a listing's comments alone failed, and the revision it was to bring.
  const [threadFailed, setThreadFailed] = useState<Record<string, { failure: Failure; revision: number } | undefined>>({});
  const unreachable = useUnreachable();
  useEffect(() => resetReachability, []);
  const { route, navigate } = useRoute();
  const { screen } = route;
  // The listing whose point is being placed on the map.
  const [placingId, setPlacingId] = useState<string | null>(null);
  const wide = useWide();
  // The assistant's conversation, and its panel beside a listing or a comparison.
  const chat = useConversation();
  const askOpener = useRef<HTMLElement | null>(null);
  const routeId = screen === "listing" ? (route.id ?? null) : null;
  // Each listing's latest land value lookup, so that one listing's answer never clears another's card.
  const [landLookups, setLandLookups] = useState<Record<string, "pending" | "miss">>({});
  const setLandLookup = (id: string, state?: "pending" | "miss") =>
    setLandLookups(({ [id]: _, ...others }) => (state ? { ...others, [id]: state } : others));
  const model = assumptions && suggestions ? { assumptions, suggestions } : null;
  const lastVisit = useLastVisit(model, loaded && model != null);
  const toast = useSaveToast();
  // One saver a pin, so two pins never roll each other back.
  const pins = useRef(new Map<string, ReturnType<typeof createPinSaver>>());
  const listRead = useRef(0);
  // Counts the writes, so that a reload that started before one does not undo it.
  const written = useRef(0);
  // The listing on show stays on screen when a reload finds it removed elsewhere, with whatever was typed into it.
  const lastShown = useRef<DeskListing | null>(null);
  /** Changes the rows and the copy kept of the listing on screen. */
  const showRows = useCallback((action: SetStateAction<DeskListing[]>) => {
    // A save may answer after its listing has left the rows. The copy on screen takes it too, or the text is lost.
    const shown = lastShown.current;
    if (shown && typeof action === "function") lastShown.current = action([shown]).find((row) => row.id === shown.id) ?? shown;
    setRows(action);
  }, []);
  /** A change to the rows that the server takes too: a reload already under way is then out of date. */
  const writeRows = useCallback(
    (action: SetStateAction<DeskListing[]>) => {
      written.current += 1;
      showRows(action);
    },
    [showRows],
  );
  // Requests for a row are numbered as they are sent.
  const requests = useRef(0);
  const eventOrder = useEventOrder(requests);
  const { upcoming, upcomingFailed, loadUpcoming, actions: eventActions } = useEventDesk(token, writeEvent, readEvents);
  const [people, setPeople] = useState<PeopleResponse | null>(null);
  // Closing the question lasts until the desk is loaded again.
  const [personAsked, setPersonAsked] = useState(false);
  const peopleRead = useRef(0);
  const introduction = useIntroduction(loaded, people);
  // The question of who this is, opened by a rating or a comment.
  const [choosing, setChoosing] = useState(false);
  const ratings = useRef(new Map<string, Queue>()).current;
  // The presses still on their way are drawn over the rows, so a press or its answer renders them again.
  const [presses, setPresses] = useState(0);
  const rows = useMemo(() => stored.map((row) => withPendingRatings(row, ratings)), [stored, presses]);
  // `null` until read, so the settings card never offers to write over a list it has not seen.
  const [places, setPlaces] = useState<Place[] | null>(null);
  const placesRead = useRef(0);
  // `null` until read, as the places are.
  const [rentIndexes, setRentIndexes] = useState<RentIndex[] | null>(null);
  const rentIndexesRead = useRef(0);

  /** A part of the desk that is read by itself, so its failure stays with it. A later read wins. */
  async function reloadPart<T>(part: Part, counter: { current: number }, request: () => Promise<T>, keep: (next: T) => void) {
    const read = ++counter.current;
    partFailed(part, null);
    try {
      const next = await request();
      if (read === counter.current) keep(next);
    } catch (reason: unknown) {
      if (read === counter.current) partFailed(part, failed(reason));
    }
  }
  /** An answer of another shape is one that cannot be read. */
  const listOf = <T,>(value: T[]): T[] => {
    if (!Array.isArray(value)) throw new Error("Unreadable answer.");
    return value;
  };

  /** The owner's Mietspiegel tables. */
  const reloadRentIndexes = (nextToken: string) =>
    reloadPart("rentIndexes", rentIndexesRead, async () => listOf(await loadRentIndexes(nextToken)), setRentIndexes);
  /** The household's places. */
  const reloadPlaces = (nextToken: string) =>
    reloadPart("places", placesRead, async () => listOf((await loadPlaces(nextToken)).places), setPlaces);
  /** The household. Without it the desk works as before. */
  const reloadPeople = (nextToken: string) =>
    reloadPart(
      "people",
      peopleRead,
      async () => {
        const next = await loadPeople(nextToken);
        listOf(next?.people);
        return next;
      },
      setPeople,
    );
  const reloadAi = (nextToken: string) =>
    reloadPart("ai", aiRead, async () => loadAiSettings(nextToken), (next) => next && setAiSettings(next));

  async function refresh(nextToken: string) {
    void reloadPeople(nextToken);
    void reloadPlaces(nextToken);
    void reloadRentIndexes(nextToken);
    const ai = reloadAi(nextToken);
    const sent = ++requests.current;
    const [list, model] = await Promise.all([loadListings(nextToken), loadAssumptions(nextToken), ai]);
    // The list is light again, so rows must ask for their detail again.
    asked.current.clear();
    showList(list, sent);
    setTyped("");
    setLoaded(true);
    setLoadedAt(new Date());
    setPicked((current) => keptPicks(current, list));
    setAssumptions(model.assumptions);
    setStates(model.states);
    setMarket(model.market);
    setSuggestions(model.suggestions);
    void loadUpcoming(nextToken);
    return list;
  }

  /** The list again after the assumptions changed, so every score is current. A later read wins. */
  async function reloadList() {
    const read = ++listRead.current;
    const sent = ++requests.current;
    const list = await loadListings(token);
    if (read !== listRead.current) return;
    asked.current.clear();
    showList(list, sent);
    setLoadedAt(new Date());
    setPicked((current) => keptPicks(current, list));
  }

  /** The list as it answered request `sent`. */
  function showList(list: DeskListing[], sent: number) {
    const merges = new Map(list.map((row) => [row.id, eventOrder.merge(row.id, sent)]));
    setRows((current) => {
      const held = new Map(current.map((row) => [row.id, row]));
      return list.map((row) => merges.get(row.id)!(row, held.get(row.id)));
    });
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
      setDeskFailure(null);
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
        setDeskFailure(failed(reason));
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
    setDeskFailure(null);
    void load(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [session, authed, token]);

  /** The homes to show: a listing linked to another is the same home as that one. */
  const homes = useMemo(() => rows.filter((row) => !row.duplicateOf), [rows]);
  const voters = useMemo<Voters | null>(
    () => (people ? { people: people.people.map((person) => person.id), me: people.me?.id ?? null } : null),
    [people],
  );
  /** Every filter but the status tab, in the chosen order. The status tabs count these. */
  const offered = useMemo(() => applyFilters(homes, { ...filters, status: "all" }, places ?? NO_PLACES, voters), [homes, filters, places, voters]);
  const visible = useMemo(() => offered.filter((row) => filters.status === "all" || row.status === filters.status), [offered, filters.status]);
  useEffect(() => saveFilters(filters), [filters]);

  // The card writes the whole list, so it starts from what another device may have changed. The rows carry the distances.
  useEffect(() => {
    if (screen === "settings" && loaded) void reloadPlaces(token).then(reloadList).catch(loadFailed);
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

  const routed = routeId ? stored.find((row) => row.id === routeId) : undefined;
  if (routed || lastShown.current?.id !== routeId) lastShown.current = routed ?? null;
  const gone = routed || !lastShown.current ? null : withPendingRatings(lastShown.current, ratings);
  // An address that names a listing shows that one or none, never another.
  const active = routeId
    ? (rows.find((row) => row.id === routeId) ?? gone)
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

  // A reopened conversation keeps its own listings. What is gone of them is not replaced by what is on screen.
  const pinned = chat.about && rows.filter((row) => chat.about!.includes(row.id));

  // The listings that show their detail now. A reload reads it when its answer arrives, after any navigation.
  const onScreen = useRef<string[]>([]);
  onScreen.current = screen === "listing" ? (active ? [active.id] : []) : screen === "compare" ? picked : [];

  // The list leaves out the long text, and the land value is looked up on demand. Both come from the detail route,
  // so the row on show loads it once. That covers the first row shown without a click as well.
  const asked = useRef(new Set<string>());
  // Changes made while a read or save of a row is on its way. Its answer may be older than they are.
  const reading = useRef(new Map<string, Set<RowChange[]>>());
  // An answer to a detail read sent before the one a row already shows is dropped.
  const detailShown = useRef(new Map<string, number>());
  // The latest land value lookup of a row. Only its answer says whether that row is still waiting or came back without.
  const landAsked = useRef(new Map<string, number>());
  // When a save last replaced a whole row, in the same numbering.
  const replaced = useRef(new Map<string, number>());
  const olderThanSave = (id: string, sent: number) => sent < (replaced.current.get(id) ?? 0);
  /** Records that the read numbered `sent` is shown, unless a later read or save already is. */
  function takeDetail(id: string, sent: number) {
    if (olderThanSave(id, sent) || sent < (detailShown.current.get(id) ?? 0)) return false;
    detailShown.current.set(id, sent);
    return true;
  }
  // Set by Try again, so that the next read also starts a failed lookup over.
  const retryAsked = useRef(false);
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
    setDetailFailed((held) => ({ ...held, [shownId]: false }));
    if (shownNeedsLand) setLandLookup(shownId, "pending");
    const retry = retryAsked.current;
    retryAsked.current = false;
    const sent = ++requests.current;
    if (shownNeedsLand) landAsked.current.set(shownId, sent);
    void withMissed(shownId, loadListing(token, shownId, retry), (fresh) => {
      const taken = takeDetail(shownId, sent);
      if (taken) {
        const merge = eventOrder.merge(shownId, sent);
        setRows((current) => current.map((item) => (item.id === shownId ? merge(fresh, item) : item)));
      } else takeOpinions(shownId, fresh);
      // A save overtook this read, so what it looked up is read again for the listing as it is now.
      if (!taken && olderThanSave(shownId, sent)) {
        asked.current.delete(key);
        setDetailAttempt((held) => held + 1);
      }
      if (!shownNeedsLand || landAsked.current.get(shownId) !== sent) return;
      // A dropped answer says nothing about the value. The card only shows while the row is without one.
      setLandLookup(shownId, !taken || fresh.bodenrichtwert?.status === "unknown" ? "miss" : undefined);
    })
      .catch(() => {
        asked.current.delete(key);
        if (shownNeedsFull) setDetailFailed((held) => ({ ...held, [shownId]: true }));
        if (shownNeedsLand && landAsked.current.get(shownId) === sent) setLandLookup(shownId, "miss");
      });
  }, [shownId, shownStamp, shownNeedsFull, shownNeedsLand, authed, token, detailAttempt]);

  // An answer older than the comments on show leaves them unread on a listing that is otherwise complete.
  const unreadComments = active?.descriptionFindings != null && active.comments === null && (active.commentCount ?? 0) > 0;
  useEffect(() => {
    if (!shownId || !authed || !unreadComments) return;
    setThreadFailed((held) => ({ ...held, [shownId]: undefined }));
    // A late whole-row answer can carry an older row revision than the one the thread is already known to have.
    void readOpinions(shownId, Math.max(active.opinionRevision, stampsOf(active).thread.at));
  }, [shownId, unreadComments, authed]);

  /** Reads a listing's detail into its row. */
  function readDetail(id: string) {
    const sent = ++requests.current;
    return withMissed(id, loadListing(token, id), (fresh) => {
      if (fresh.id !== id) return;
      if (!takeDetail(id, sent)) return takeOpinions(id, fresh);
      const merge = eventOrder.merge(id, sent);
      setRows((current) => current.map((item) => (item.id === id ? merge(fresh, item) : item)));
    });
  }

  // A trial on the comparison runs `analyze()` on what only the detail response carries.
  const unread = screen === "compare" ? compared.filter((row) => row.listing.offer === "buy" && !row.analysisInputs) : [];
  const unreadStamps = unread.map((row) => `${row.id}:${row.updatedAt}`).join(" ");
  useEffect(() => {
    if (!authed) return;
    for (const { id, updatedAt } of unread) {
      const key = `compare:${id}:${updatedAt}`;
      if (asked.current.has(key)) continue;
      asked.current.add(key);
      // The column keeps the list's figures, and the next visit asks again.
      void readDetail(id).catch(() => asked.current.delete(key));
    }
  }, [unreadStamps, authed, token]);

  /** Asks for the detail again, after it failed or came without the land value. */
  function retryDetail() {
    if (!shownId) return;
    asked.current.delete(`${shownId}:${shownStamp}`);
    retryAsked.current = true;
    setDetailAttempt((held) => held + 1);
  }

  /** Reads the places, travel times, flood zone, heritage and broadband again. Only they are taken over, as the hooks that fill them do. */
  async function retryLookups(id: string) {
    const fresh = await loadListing(token, id, true);
    setRows((current) => current.map((row) => (row.id === id ? { ...row, nearby: fresh.nearby, travelTimes: fresh.travelTimes, flood: fresh.flood, heritage: fresh.heritage, broadband: fresh.broadband } : row)));
  }

  /**
   * What the others changed, read when the person comes back. The listings on screen are read in full at once, so
   * nothing on them unmounts and takes what was typed with it.
   */
  async function reloadOnReturn() {
    const read = ++listRead.current;
    const writes = written.current;
    void reloadPeople(token);
    try {
      // A detail that cannot be read is kept as `null`, and the row stays as it was.
      const details = new Map<string, { sent: number; found: DeskListing | null }>();
      const readDetails = (ids: string[]) =>
        Promise.all(
          ids.map(async (id) => {
            const sent = ++requests.current;
            details.set(id, { sent, found: await loadListing(token, id).catch(() => null) });
          }),
        );
      const listSent = ++requests.current;
      const [list] = await Promise.all([loadListings(token), readDetails(onScreen.current)]);
      // Somebody may have gone to another listing meanwhile. Only its detail is missing; the list is not read twice.
      for (let missing; (missing = onScreen.current.filter((id) => !details.has(id))).length; ) await readDetails(missing);
      if (read !== listRead.current || writes !== written.current) return;
      asked.current.clear();
      const taken = new Map<string, (held: DeskListing | undefined) => DeskListing>();
      for (const [id, { sent, found }] of details) {
        if (found?.id !== id) continue;
        if (!takeDetail(id, sent)) {
          // A later read of the rest is shown. This one's ratings and comments can still be the newer ones.
          taken.set(id, (held) => (held ? { ...held, ...opinionsOf(found, held) } : found));
          continue;
        }
        const merge = eventOrder.merge(id, sent);
        taken.set(id, (held) => merge(found, held));
      }
      for (const row of list) {
        if (details.has(row.id)) continue;
        const merge = eventOrder.merge(row.id, listSent);
        taken.set(row.id, (held) => merge(row, held));
      }
      setRows((current) => {
        const byId = new Map(current.map((item) => [item.id, item]));
        return list.map((row) => {
          const held = byId.get(row.id);
          return taken.get(row.id)?.(held) ?? held ?? row;
        });
      });
      setLoadedAt(new Date());
      setPicked((current) => keptPicks(current, list));
    } catch (reason: unknown) {
      loadFailed(reason);
    }
  }
  useReturnReload(authed && loaded ? loadedAt : null, reloadOnReturn);

  const me = people?.me?.id ?? null;
  const household = {
    people: people?.people ?? [],
    me,
    ask: () => setChoosing(true),
    ...useOpinionWrites(token, me, ratings, () => setPresses((held) => held + 1), changeRow, commentWrite),
    threadFailure,
    reread: (id: string) => readOpinions(id, threadFailed[id]?.revision ?? 0),
  };

  useNearby(showsDetail && authed ? active : null, token, setRows);
  useTravelTimes(showsDetail && authed ? active : null, token, setRows);
  useFlood(showsDetail && authed ? active : null, token, setRows);
  useHeritage(showsDetail && authed ? active : null, token, setRows);
  useBroadband(showsDetail && authed ? active : null, token, setRows);

  function ask(about: ScopeKind, opener: HTMLElement) {
    askOpener.current = opener;
    // The panel is about what is on screen, not about what a reopened conversation was.
    chat.setAbout(null);
    chat.setWanted(about);
    openInAddress("ask", "1");
  }

  /** The navigation's entry opens the panel about what is on screen, and closes it again. */
  function toggleAsk(opener: HTMLElement) {
    if (route.ask) return closeInAddress("ask");
    const about = screen === "listing" && active ? "listing" : screen === "compare" && compared.length >= 2 ? "compare" : "portfolio";
    ask(about, opener);
  }

  /** A button that opens the panel with its question already asked. */
  const askNow = (key: "chat.prompt.estimate" | "chat.prompt.notes") => (opener: HTMLElement) => {
    const question = t(key);
    ask("listing", opener);
    chat.press(question);
    void chat.submit(token, question, scopeFor("listing", active, []));
  };

  const checklistActions = (id: string) => ({
    load: async () => (await loadChecklist(token, id)).items,
    put: (key: string, body: Parameters<typeof putChecklistItem>[3]) => putChecklistItem(token, id, key, body),
    add: (text: string) => addChecklistItem(token, id, text),
    patch: (itemId: string, body: Parameters<typeof patchChecklistItem>[3]) => patchChecklistItem(token, id, itemId, body),
    remove: (itemId: string) => removeChecklistItem(token, id, itemId),
    batch: (body: Parameters<typeof patchChecklist>[2]) => patchChecklist(token, id, body),
  });

  function open(id: string) {
    navigate({ screen: "listing", id });
  }

  async function addListing(body: NewListing) {
    const { created: _, ...added } = await createListing(token, body);
    writeRows((current) => [added, ...current.filter((row) => row.id !== added.id)]);
    toast.done({ key: "add.done" });
    open(added.id);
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

  /**
   * Hands on the server's snapshot of one row with the changes made while it was on its way. `take` runs in the
   * same step, so no other answer can get in between and be overwritten.
   */
  async function withMissed(id: string, request: Promise<DeskListing>, take: (fresh: DeskListing) => void) {
    const missed: RowChange[] = [];
    const reads = reading.current.get(id) ?? new Set();
    reading.current.set(id, reads.add(missed));
    try {
      const answer = await request;
      take(missed.reduce((row, change) => change(row), answer));
    } finally {
      reads.delete(missed);
    }
  }

  async function mutate(id: string, body: ListingPatch) {
    const sent = ++requests.current;
    await withMissed(id, saveListing(token, id, body), (updated) => replaceRow(id, updated, sent));
  }

  /** A save that answers with the whole row. Detail reads sent before this answer are older than it. */
  function replaceRow(id: string, updated: DeskListing, sent: number) {
    replaced.current.set(id, ++requests.current);
    const merge = eventOrder.merge(id, sent);
    writeRows((current) => current.map((row) => (row.id === id ? merge(updated, row) : row)));
  }

  function changeRow(id: string, change: RowChange) {
    reading.current.get(id)?.forEach((missed) => missed.push(change));
    writeRows((current) => current.map((row) => (row.id === id ? change(row) : row)));
  }

  /** A viewing or deadline the server has taken. */
  function writeEvent(id: string, change: RowChange) {
    eventOrder.wrote(id);
    changeRow(id, change);
  }

  /**
   * Reads the viewings and deadlines again. Only they are taken, as a status saved meanwhile must not be turned
   * back, and nothing is replayed onto them. A read is not a write, so a reload under way still counts.
   */
  async function readEvents(id: string) {
    const sent = ++requests.current;
    const { events, nextEvent } = await loadListing(token, id);
    if (!eventOrder.take(id, sent)) return;
    showRows((current) => current.map((row) => (row.id === id ? { ...row, events, nextEvent } : row)));
  }

  function commentWrite(id: string, change: RowChange, revision?: number) {
    changeRow(id, change);
    // The reply brings the count but not what others wrote meanwhile, so the thread is read again.
    if (revision !== undefined) void readOpinions(id, revision);
  }

  /** Takes only the ratings and comments of an answer, and only the parts it is newer for. */
  function takeOpinions(id: string, fresh: DeskListing) {
    showRows((current) => current.map((row) => (row.id === id ? { ...row, ...opinionsOf(fresh, row) } : row)));
  }

  /** A failure is shown for as long as the thread it was to bring has not arrived by another way. */
  function threadFailure(id: string): Failure | undefined {
    const held = threadFailed[id];
    const row = held && (rows.find((item) => item.id === id) ?? gone);
    if (!held || !row || (row.comments && stampsOf(row).thread.read >= held.revision)) return undefined;
    return held.failure;
  }

  /** Reads the ratings and comments again, which are to be of `revision` or later. Only they are taken, as with the viewings. */
  async function readOpinions(id: string, revision: number) {
    try {
      await withMissed(id, loadListing(token, id), (fresh) => {
        takeOpinions(id, fresh);
        setThreadFailed((held) => (held[id] && fresh.opinionRevision >= held[id].revision ? { ...held, [id]: undefined } : held));
      });
    } catch (reason: unknown) {
      setThreadFailed((held) => ({ ...held, [id]: { failure: failed(reason), revision: Math.max(revision, held[id]?.revision ?? 0) } }));
    }
  }

  /** A link changes several rows and their medians, so they are all read again. */
  async function writeDuplicate(write: () => Promise<unknown>) {
    try {
      await write();
    } catch {
      toast.failed();
      return;
    }
    written.current += 1;
    toast.saved();
    await reloadOnReturn();
  }

  const duplicateActions = {
    link: (id: string, of: string | null) =>
      writeDuplicate(async () => {
        await linkDuplicate(token, id, of);
        // A linked listing is no longer on the list, so it cannot stay picked for comparing.
        if (of) setPicked((current) => current.filter((item) => item !== id));
      }),
    dismiss: (id: string, other: string) => writeDuplicate(() => dismissDuplicate(token, id, other)),
  };

  /** "Move to Passed" on a shortlist row, with the toast's Undo. */
  function passFromList(id: string) {
    const previous = rows.find((row) => row.id === id)?.status;
    if (previous === undefined) return;
    const send = (status: string, undo?: () => void) => {
      void mutate(id, { status }).then(
        () => toast.saved({ undo }),
        () => toast.failed({ retry: () => send(status, undo) }),
      );
    };
    send("pass", () => send(previous));
  }

  function changeFiles(id: string, change: FileChange) {
    changeRow(id, (row) => withFiles(row, change));
  }

  function movePin(id: string, latitude: number, longitude: number) {
    const listing = rows.find((row) => row.id === id)?.listing;
    if (!listing || listing.latitude == null || listing.longitude == null) return;
    const from: Point = { latitude: listing.latitude, longitude: listing.longitude, approximate: listing.locationPrecision === "approximate" };
    let saver = pins.current.get(id);
    if (!saver) {
      saver = createPinSaver(from, (point) => mutate(id, point), (point) => {
        writeRows((current) => current.map((row) => (row.id === id ? { ...row, listing: { ...row.listing, ...point } } : row)));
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
    if (row) setFilters((current) => revealing(row, current, voters));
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

  // What the app around the desk is told: a card of `Gate.tsx` or the desk. Checking is neither.
  const atGate = blocked !== null || !authed || submitting;
  const shownToApp = session === "checking" ? null : atGate ? "gate" : "ready";
  const toldApp = useRef<typeof shownToApp>(null);
  useEffect(() => {
    if (!shownToApp || shownToApp === toldApp.current) return;
    toldApp.current = shownToApp;
    sendToApp(shownToApp);
  }, [shownToApp]);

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
    chat.clear();
  }

  const deskLoad: Load = { loaded, failure: deskFailure, pending: !loaded && (retrying || !deskFailure) };
  /** A settings card: its title stands while the card loads or fails. */
  function part(name: Part, title: MessageKey, data: unknown, retry: () => void, card: () => ReactNode) {
    if (data != null) return card();
    const failure = partFailures[name] ?? null;
    return (
      <>
        <h2>{t(title)}</h2>
        <LoadState
          load={{ loaded: false, failure, pending: !failure }}
          compact
          title={t("load.part", { name: t(title) })}
          onRetry={retry}
          placeholder={<FieldsSkeleton />}
        />
      </>
    );
  }

  // The list and its map are one screen; on a phone the map has its own address.
  const listed = screen === "shortlist" || screen === "map";
  const backToList = <a href={formatRoute({ screen: "shortlist" })}>{t("nav.shortlist")}</a>;

  // The full page is the assistant itself.
  const canAsk = screen !== "ask" && screen !== "askHistory";
  const panelShown = route.ask === true && canAsk;

  const desk = (
    <Shell
      screen={screen}
      asking={panelShown}
      // On a phone the entry goes to the full page.
      onAsk={wide && canAsk ? toggleAsk : undefined}
      bars={
        <>
          {unreachable ? <Unreachable loadedAt={loadedAt} busy={retrying} onRetry={retry} /> : null}
          {/* Before the first load, a screen that needs the listings says it in its own card. */}
          {loadError && (loaded || screen === "settings" || screen === "ask" || screen === "askHistory" || screen === "upcoming") ? <p className="error desk-error">{say(loadError)}</p> : null}
        </>
      }
    >
      {listed ? (
        <Shortlist
          mapRoute={screen === "map"}
          loaded={loaded}
          load={deskLoad}
          onReload={retry}
          removed={lastId === ""}
          total={homes.length}
          rows={homes}
          saved={rows}
          model={model}
          lastVisit={lastVisit}
          offered={offered}
          visible={visible}
          filters={filters}
          voters={voters}
          onFilters={setFilters}
          picked={picked}
          onPick={togglePick}
          onClearPicks={() => setPicked([])}
          onOpen={open}
          onMove={movePin}
          onPass={passFromList}
          upcoming={upcoming?.length ?? null}
          placing={placing}
          onPlace={place}
          onCancelPlacing={cancelPlacing}
          onSetPoint={setPoint}
          onAdd={addListing}
          question={
            people && people.me === null && !personAsked ? (
              <PersonBar token={token} people={people.people} onChanged={() => reloadPeople(token)} onDismiss={() => setPersonAsked(true)} />
            ) : null
          }
        />
      ) : (
        <main className="main">
          {screen === "assumptions" && !loaded ? (
            <AssumptionsLayout section={route.section}>
              <h1>{t("settings.title")}</h1>
              <p className="lede">{t("settings.lede")}</p>
              <LoadState load={deskLoad} title={t("load.assumptions")} onRetry={retry} placeholder={<AssumptionsSections />} />
            </AssumptionsLayout>
          ) : null}
          {screen === "assumptions" && assumptions && market && suggestions ? (
            <AssumptionsForm
              section={route.section}
              sets={(page) => (
                <AssumptionSets
                  token={token}
                  live={assumptions}
                  page={page}
                  onActivated={(next) => {
                    setAssumptions(next.assumptions);
                    setMarket(next.market);
                    setSuggestions(next.suggestions);
                    void reloadList().catch(loadFailed);
                  }}
                />
              )}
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
              phone={inApp() ? <ThisPhone people={people} onIntroduce={introduction.show} /> : undefined}
              people={part("people", "people.title", people, () => void reloadPeople(token), () => (
                <PeopleSettings token={token} data={people!} onChanged={() => reloadPeople(token)} />
              ))}
              calendar={<CalendarFeed token={token} />}
              places={part("places", "places.title", places, () => void reloadPlaces(token), () => (
                <PlacesSettings
                  token={token}
                  places={places!}
                  onChanged={async () => {
                    await reloadPlaces(token);
                    // The rows carry the distances. The save worked, so a list that cannot be read is not a failed save.
                    void reloadList().catch(loadFailed);
                  }}
                />
              ))}
              rentIndexes={part("rentIndexes", "rentIndex.title", rentIndexes, () => void reloadRentIndexes(token), () => (
                <RentIndexSettings
                  token={token}
                  indexes={rentIndexes!}
                  onChanged={async () => {
                    await reloadRentIndexes(token);
                    // Estimates follow the indexes. The save worked, so a list that cannot be read is not a failed save.
                    void reloadList().catch(loadFailed);
                  }}
                />
              ))}
              model={part("ai", "ai.title", aiSettings, () => void reloadAi(token), () => (
                <AiSettingsForm
                  key={JSON.stringify(aiSettings)}
                  initial={aiSettings!}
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
              ))}
            />
          ) : null}
          {screen === "ask" && !aiSettings ? (
            <section className="assistant-page">
              <div className="assistant-main">
                <div className="assistant-column">
                  <ChatHeading />
                  <LoadState
                    load={{ loaded: false, failure: partFailures.ai ?? null, pending: !partFailures.ai }}
                    compact
                    title={t("load.part", { name: t("ask.title") })}
                    onRetry={() => void reloadAi(token)}
                    placeholder={<FieldsSkeleton />}
                  />
                </div>
              </div>
            </section>
          ) : null}
          {screen === "askHistory" ? (
            <History
              token={token}
              chat={chat}
              people={people}
              peopleFailure={partFailures.people ?? null}
              onPeople={() => reloadPeople(token)}
              onOpened={() => navigate({ screen: "ask" })}
            />
          ) : null}
          {screen === "ask" && aiSettings ? (
            <ChatPanel
              token={token}
              active={pinned ? (pinned.length === 1 ? pinned[0]! : null) : active}
              compared={pinned && pinned.length > 1 ? pinned : compared}
              saved={loaded ? homes.length : undefined}
              conversation={chat}
              aiConfigured={aiSettings.configured}
              model={aiSettings.model}
              onOpenAiSettings={() => navigate({ screen: "settings" })}
            />
          ) : null}
          {screen === "upcoming" ? <Upcoming events={upcoming} failed={upcomingFailed} onRetry={() => loadUpcoming(token)} /> : null}
          {screen === "compare" && !loaded ? (
            <LoadState
              load={deskLoad}
              title={t("load.compare")}
              onRetry={retry}
              heading={<h1 className="ui-hidden">{t("compare.title")}</h1>}
              placeholder={<CompareSkeleton columns={Math.max(2, picked.length)} />}
            />
          ) : null}
          {screen === "compare" && compared.length >= 2 ? (
            <Compare rows={compared} saved={homes} assumptions={assumptions} onAdd={togglePick} onRemove={togglePick} onAsk={(opener) => ask("compare", opener)} />
          ) : null}
          {screen === "compare" && loaded && compared.length < 2 ? (
            <section className="empty">
              <h1 className="mark">{t("compare.title")}</h1>
              <p className="lede">{t("compare.pickTwo")}</p>
              <a href={formatRoute({ screen: "shortlist" })}>{t("nav.shortlist")}</a>
            </section>
          ) : null}
          {gone ? (
            <section className="block" role="status">
              <p>{t("app.removedElsewhere")}</p>
              <button
                className="quiet"
                type="button"
                onClick={() => {
                  lastShown.current = null;
                  setLastId("");
                  navigate({ screen: "shortlist" }, { replace: true });
                }}
              >
                {t("app.dismiss")}
              </button>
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
              onAsk={(opener) => ask("listing", opener)}
              onFillEstimate={aiSettings?.configured ? askNow("chat.prompt.estimate") : undefined}
              onFillNotes={aiSettings?.configured ? askNow("chat.prompt.notes") : undefined}
              onBack={() => navigate({ screen: "shortlist" })}
              assumptions={assumptions}
              onAssumptions={keepAssumptions}
              onDetails={(body) => mutate(active.id, body)}
              onStatus={(next) => mutate(active.id, { status: next })}
              onNotes={(notes) => mutate(active.id, { notes })}
              onOffline={(offline) => mutate(active.id, { offline })}
              onCorrect={(correction) => mutate(active.id, correction)}
              onRemove={async () => {
                const id = active.id;
                try {
                  await removeListing(token, id);
                  // Removed here, so there is nothing to hold on to.
                  lastShown.current = null;
                  // Listings linked to it are listings of their own again, as the server has them.
                  writeRows((current) =>
                    current.filter((row) => row.id !== id).map((row) => (row.duplicateOf === id ? { ...row, duplicateOf: null } : row)),
                  );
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
              offers={offerActions(token, active.id, changeRow)}
              checklist={checklistActions(active.id)}
              onClearPoint={() => mutate(active.id, { clearPoint: true })}
              onSetPoint={(latitude, longitude) => mutate(active.id, { latitude, longitude })}
              // The map cannot place a listing that is gone, and going there would drop what was typed.
              onPlace={gone ? undefined : () => place(active.id)}
              landPending={landLookups[active.id] === "pending" && active.bodenrichtwert?.status === "unknown"}
              landMiss={landLookups[active.id] === "miss" && active.bodenrichtwert?.status === "unknown"}
              detailFailed={detailFailed[active.id] && active.descriptionFindings == null}
              onRetryDetail={retryDetail}
              onRetryLookups={() => retryLookups(active.id)}
              aiConfigured={Boolean(aiSettings?.configured)}
              onExtractAi={async () => {
                const sent = ++requests.current;
                await withMissed(active.id, extractListingWithAi(token, active.id), (updated) => replaceRow(active.id, updated, sent));
              }}
              rentIndexes={rentIndexes ?? []}
              others={rows}
              duplicates={duplicateActions}
              onLoadInquiry={(useLlm) => loadListingInquiry(token, active.id, useLlm)}
              onFiles={(change) => changeFiles(active.id, change)}
            />
          ) : null}
          {/* Neither the placeholders nor the failed card has the listing's title. */}
          {showsDetail && !active && !loaded ? <h1 className="ui-hidden">{t("app.listingHeading")}</h1> : null}
          {showsDetail && !active ? (
            <LoadState
              load={deskLoad}
              title={t("load.listing")}
              onRetry={retry}
              placeholder={<ListingSkeleton />}
              isEmpty
              empty={
                <section className="empty">
                  <h1 className="mark">{t("app.unknownTitle")}</h1>
                  <p className="lede">{t("app.unknownText")}</p>
                  {backToList}
                </section>
              }
            />
          ) : null}
        </main>
      )}
      {/* Mounted while closed, so that it can leave through its animation. */}
      {canAsk ? (
        <AskPanel
          open={route.ask === true}
          token={token}
          chat={chat}
          active={screen === "listing" ? active : null}
          compared={compared}
          settings={aiSettings}
          settingsFailure={partFailures.ai ?? null}
          onRetrySettings={() => void reloadAi(token)}
          onClose={() => closeInAddress("ask")}
          returnFocus={askOpener}
        />
      ) : null}
      <Dialog open={choosing && me === null} onOpenChange={setChoosing} title={t("people.who")}>
        <PersonChoice token={token} people={people?.people ?? []} onChanged={() => reloadPeople(token)} />
      </Dialog>
      <Introduction
        token={token}
        people={people}
        introduction={introduction}
        // Not asked again above the list until the next start.
        onSkip={() => setPersonAsked(true)}
        onChanged={() => reloadPeople(token)}
        onFinish={() => {
          introduction.close();
          if (screen !== "shortlist") navigate({ screen: "shortlist" });
        }}
      />
    </Shell>
  );
  // The same token the API calls send: none behind a sign-in proxy.
  return (
    <DeskToken.Provider value={session === "proxy" ? "" : token}>
      <DeskProposals.Provider value={{ rows, states, save: mutate, read: readDetail, events: eventActions, checklist: checklistActions }}>
        <DeskPlaces.Provider value={places ?? NO_PLACES}>
          <DeskHousehold.Provider value={household}>{desk}</DeskHousehold.Provider>
        </DeskPlaces.Provider>
      </DeskProposals.Provider>
    </DeskToken.Provider>
  );
}
