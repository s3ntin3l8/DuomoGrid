import { useRef, useState, type ReactNode } from "react";
import { AddListing } from "./AddListing";
import { LazyMap } from "./LazyMap";
import type { DeskListing, NewListing } from "./api";
import { Changes, type LastVisitState } from "./ChangesButton";
import type { Model } from "./changes";
import { FilterBar } from "./FilterBar";
import { activeCount, DEFAULT_FILTERS, OFFERS, splitOffline, STATUS_TABS, withOffer, type ListFilters, type StatusTab, type Voters } from "./filters";
import { plural, t } from "./i18n";
import { placingView, splitByPoint } from "./mapModel";
import { OfflineRow } from "./OfflineRow";
import { PinCard } from "./PinCard";
import { formatRoute } from "./route";
import { ShortlistEmpty } from "./ShortlistEmpty";
import { ShortlistRow } from "./ShortlistRow";
import { ShortlistSkeleton } from "./Skeleton";
import { Button } from "./ui/Button";
import { Chip } from "./ui/Chip";
import { CrossFade } from "./ui/CrossFade";
import { Failed, LoadState, type Load } from "./ui/LoadState";
import { Tabs } from "./ui/Tabs";
import { UnplacedList } from "./UnplacedList";
import { useWide } from "./useWide";
import { focusTab } from "./focusTab";
import { MAX_COMPARED } from "./Compare";
import "./shortlist.css";


/**
 * The shortlist. From 760 px the list stands beside the map and the two are linked; below that the list is alone and
 * the map has the address `#/map`.
 */
export function Shortlist({
  mapRoute,
  loaded,
  load,
  onReload,
  removed,
  total,
  rows,
  saved,
  model,
  lastVisit,
  offered,
  visible,
  filters,
  voters,
  onFilters,
  picked,
  onPick,
  onClearPicks,
  onOpen,
  onMove,
  onPass,
  upcoming,
  placing,
  onPlace,
  onCancelPlacing,
  onSetPoint,
  question,
  onAdd,
}: {
  mapRoute: boolean;
  loaded: boolean;
  /** The read of the listings, and how to repeat it. */
  load: Load;
  onReload: () => unknown;
  /** A listing was just removed, which the list alone would not say. */
  removed: boolean;
  total: number;
  /** Every saved home, for the names of the picks and the towns to filter by. */
  rows: DeskListing[];
  /** Every saved listing, linked ones too: a price cut on the other portal is still news. */
  saved: DeskListing[];
  /** The assumptions and what the market suggests; `null` until loaded. */
  model: Model | null;
  lastVisit: LastVisitState;
  /** After every filter but the status tab: what the tabs count. */
  offered: DeskListing[];
  /** After the status tab as well: the rows and the pins. */
  visible: DeskListing[];
  filters: ListFilters;
  /** Who the "Our view" filter reads; `null` until the household is read. */
  voters: Voters | null;
  onFilters: (next: ListFilters) => void;
  picked: string[];
  onPick: (id: string) => void;
  onClearPicks: () => void;
  onOpen: (id: string) => void;
  onMove: (id: string, latitude: number, longitude: number) => void;
  /** Moves a listing that left the portal to Passed, from its row. */
  onPass: (id: string) => void;
  /** How many viewings and deadlines are coming. Null while that is not known. */
  upcoming: number | null;
  /** The listing whose point is being placed on the map. */
  placing: DeskListing | null;
  onPlace: (id: string) => void;
  onCancelPlacing: () => void;
  /** Saves the point of the placed listing and ends placing it. It rejects when the save failed. */
  onSetPoint: (id: string, latitude: number, longitude: number) => Promise<void>;
  /** Something the desk asks above the list, without blocking it. */
  question?: ReactNode;
  /** Saves a listing typed by hand and opens it. */
  onAdd: (body: NewListing) => Promise<void>;
}) {
  const wide = useWide();
  const [chosen, setChosen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // Each opening is a new form, without the last one's entries.
  const [opening, setOpening] = useState(0);
  const add = () => {
    setOpening((count) => count + 1);
    setAdding(true);
  };
  const items = useRef(new Map<string, HTMLLIElement>());
  // While a point is placed no card is shown: it would cover the map around the crosshair.
  const selected = placing ? null : (visible.find((row) => row.id === chosen) ?? null);
  const selectedId = selected?.id ?? null;
  const showList = wide || !mapRoute;
  const showMap = wide || mapRoute;
  const empty = loaded && total === 0;
  // The Open tab is where the desk starts, so only another status tab counts as a filter for the header.
  const filtered =
    activeCount(filters, voters) > 0 || (filters.status !== "all" && filters.status !== DEFAULT_FILTERS.status);
  const { unplaced } = splitByPoint(visible);
  const { listed, offline } = splitOffline(visible);
  const picks = picked.map((id) => rows.find((row) => row.id === id)).filter((row): row is DeskListing => Boolean(row));

  // A pin chosen on the map brings its row into view. A row chosen in the list stays where it is: scrolling it between
  // the press and the release moves the title from under the pointer, and the click that opens the listing is lost.
  function choosePin(id: string | null) {
    setChosen(id);
    if (id) items.current.get(id)?.scrollIntoView?.({ block: "nearest" });
  }

  const rowProps = (row: DeskListing) => ({
    ref: (node: HTMLLIElement | null) => {
      if (node) items.current.set(row.id, node);
      else items.current.delete(row.id);
    },
    row,
    selected: wide && row.id === selectedId,
    picked: picked.includes(row.id),
    onPick: () => onPick(row.id),
    onChoose: (how: "press" | "focus") => {
      if (wide) setChosen(row.id);
      else if (how === "press") onOpen(row.id);
    },
  });

  const chips = (
    <div className="sl-offers" role="group" aria-label={t("app.offerFilter")}>
      {OFFERS.map((item) => (
        <Chip key={item} pressed={filters.offer === item} onPressedChange={() => onFilters(withOffer(filters, item))}>
          {item === "all" ? t("app.all") : item === "buy" ? t("offer.buy") : t("offer.rent")}
        </Chip>
      ))}
    </div>
  );

  const unplacedBlock =
    unplaced.length > 0 ? (
      <div className="sl-unplaced">
        <p className="meta">{plural(unplaced.length, "map.missing.one", "map.missing.other")}</p>
        <UnplacedList rows={unplaced} onOpen={onOpen} onPlace={onPlace} />
      </div>
    ) : null;

  const body = (
    <div className={showList && showMap ? "sl-body sl-split" : "sl-body"}>
      {showList ? (
        <div className="sl-list">
          {question}
          {removed ? <p className="meta" role="status">{t("app.removedTitle")}</p> : null}
          <CrossFade on={filters.status}>
            {empty ? (
              <ShortlistEmpty wide={wide} onAdd={add} />
            ) : (
              <>
                <LoadState load={load} title={t("load.listings")} onRetry={onReload} placeholder={<ShortlistSkeleton />}>
                  {loaded && visible.length === 0 ? <p className="meta">{t("app.nothingInFilter")}</p> : null}
                  {listed.length > 0 ? (
                    <ul className="sl-rows">
                      {listed.map((row) => (
                        <ShortlistRow key={row.id} {...rowProps(row)} />
                      ))}
                    </ul>
                  ) : null}
                  {offline.length > 0 ? (
                    <>
                      <h2 className="sl-gone-title">{t("offline.group")}</h2>
                      <ul className="sl-rows">
                        {offline.map((row) => (
                          <OfflineRow
                            key={row.id}
                            {...rowProps(row)}
                            onPass={() => {
                              // The row is about to leave the group, so the keyboard goes to the status tabs.
                              focusTab();
                              onPass(row.id);
                            }}
                          />
                        ))}
                      </ul>
                    </>
                  ) : null}
                  {unplacedBlock}
                </LoadState>
              </>
            )}
          </CrossFade>
        </div>
      ) : null}
      {showMap ? (
        <div className="sl-map">
          {!showList && load.failure && !load.loaded ? (
            // The map has its own address on a phone, so the failure is said here.
            <Failed title={t("load.listings")} failure={load.failure} busy={load.pending} onRetry={onReload} />
          ) : empty ? (
            <p className="ui-card sl-map-empty">{t("empty.map")}</p>
          ) : (
            <>
              <LazyMap
                rows={visible}
                selectedId={selectedId}
                onSelect={choosePin}
                onMove={onMove}
                placing={
                  placing
                    ? {
                        id: placing.id,
                        title: placing.listing.title,
                        where: [placing.listing.street, placing.listing.city].filter(Boolean).join(", "),
                        view: placingView(placing, rows),
                      }
                    : null
                }
                onPlace={async (latitude, longitude) => {
                  if (!placing) return;
                  await onSetPoint(placing.id, latitude, longitude);
                  setChosen(placing.id);
                }}
                onCancelPlacing={onCancelPlacing}
              >
                {selected ? (
                  <PinCard
                    row={selected}
                    picked={picked.includes(selected.id)}
                    full={picked.length >= MAX_COMPARED}
                    onPick={() => onPick(selected.id)}
                    onOpen={() => onOpen(selected.id)}
                    onClose={() => setChosen(null)}
                  />
                ) : null}
              </LazyMap>
              {showList || placing ? null : unplacedBlock}
            </>
          )}
        </div>
      ) : null}
    </div>
  );

  return (
    <main className={showMap ? "sl sl-mapped" : "sl"}>
      <header className="sl-head">
        <h1 className="mark">{t("nav.shortlist")}</h1>
        {loaded ? (
          <p className="meta">
            {total === 0
              ? t("app.noSaved")
              : filtered
                ? t("app.filteredCount", { shown: visible.length, total })
                : t("app.savedCount", { count: total })}
          </p>
        ) : null}
      </header>
      {empty ? null : (
        <FilterBar rows={rows} filters={filters} voters={voters} onChange={onFilters}>
          {/* The full words would squeeze the search field on a phone. */}
          <Button variant="quiet" className="sl-add" aria-label={t("add.button")} onClick={add}>
            {t(wide ? "add.button" : "add.buttonShort")}
          </Button>
        </FilterBar>
      )}
      {/* On a phone there is nothing to filter before the first save. */}
      {empty && !wide ? (
        body
      ) : (
        <Tabs
          className="sl-tabs"
          label={t("shortlist.statusTabs")}
          value={filters.status}
          onValueChange={(next) => onFilters({ ...filters, status: next as StatusTab })}
          aside={
            <div className="sl-aside">
              {chips}
              <a className="sl-upcoming" href={formatRoute({ screen: "upcoming" })}>
                {upcoming === null ? t("upcoming.title") : t("upcoming.button", { count: upcoming })}
              </a>
              <Changes rows={saved} model={model} {...lastVisit} />
            </div>
          }
          tabs={STATUS_TABS.map((id) => ({
            id,
            label: (
              <>
                {t(`tab.${id}`)}
                {loaded ? <span className="sl-count"> {id === "all" ? offered.length : offered.filter((row) => row.status === id).length}</span> : null}
              </>
            ),
          }))}
          panel={body}
        />
      )}
      {picks.length >= 2 ? (
        <div className="sl-picks">
          <span>
            <strong>{t("picks.count", { count: picks.length })}</strong> · {picks.map((row) => row.listing.title).join(", ")}
          </span>
          <span className="sl-picks-actions">
            <button type="button" className="sl-picks-clear" onClick={onClearPicks}>{t("picks.clear")}</button>
            <a className="sl-picks-go" href={formatRoute({ screen: "compare" })}>{t("picks.compare", { count: picks.length })}</a>
          </span>
        </div>
      ) : null}
      <AddListing key={opening} open={adding} onOpenChange={setAdding} onAdd={onAdd} />
    </main>
  );
}
