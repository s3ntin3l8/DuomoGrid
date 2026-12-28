import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Assumptions, Attachment, DeskListing, DueDiligenceInquiry, ListingPatch, RentIndex, StateOption } from "../api";
import type { ChecklistApi } from "../checklist";
import { area, num, propertyLabel, statusLabel } from "../format";
import { Gallery, ListingViewer } from "../Gallery";
import { t } from "../i18n";
import { restorable, samePoint, type Point } from "../points";
import { Failed } from "../ui/LoadState";
import { Tabs, type Tab } from "../ui/Tabs";
import { useAutoSave } from "../ui/useAutoSave";
import type { EstimateDraft } from "../valuationModel";
import type { Trial } from "../whatIf";
import { Comments } from "./Comments";
import { CostsTab } from "./CostsTab";
import { Duplicates, type DuplicateActions } from "./Duplicates";
import type { EventActions } from "./Events";
import type { OfferActions } from "./FinancingOffers";
import { hasHistory, History } from "./History";
import { Location } from "./Location";
import { OfflineBanner } from "./OfflineBanner";
import { Overview } from "./Overview";
import { PrintSummary } from "./PrintSummary";
import { listingKind } from "./parts";
import { Property } from "./Property";
import { Questions } from "./Questions";
import { RemoveMenu } from "./RemoveMenu";
import { hasSellerText, SellerText } from "./SellerText";
import { Value } from "./Value";
import { StatusDetails } from "./StatusDetails";
import { VerdictCard } from "./VerdictCard";
import { visitTab } from "./Visit";
import "./listing.css";

export type ListingPageProps = {
  row: DeskListing;
  states: StateOption[];
  /** The tab in the address. None, or one this listing does not have, is Overview; `questions` is a section of Visit. */
  tab?: string;
  onTab: (tab: string | undefined) => void;
  budgetEur?: number | null;
  onBack: () => void;
  onStatus: (status: string) => Promise<void> | void;
  onNotes: (notes: string) => Promise<void> | void;
  onCorrect: (body: ListingPatch) => Promise<void>;
  onRemove: () => Promise<void>;
  /** Marks it as gone from the portal, or as back. Without it the menu has no such entry. */
  onOffline?: (offline: boolean) => Promise<void>;
  onClearPoint: () => Promise<void> | void;
  /** Sets the point: a placed or dragged pin, and a cleared point put back. */
  onSetPoint: (latitude: number, longitude: number) => Promise<void> | void;
  /** Opens the assistant about this listing. `opener` takes the focus back. */
  onAsk: (opener: HTMLElement) => void;
  /** Asks the assistant to fill in the value estimate. Without it the Value tab has no such button. */
  onFillEstimate?: (opener: HTMLElement) => void;
  /** Asks the assistant to take the viewing notes. Without it the checklist has no such button. */
  onFillNotes?: (opener: HTMLElement) => void;
  /** Opens the map to place a listing that has no point. */
  onPlace?: () => void;
  /** What a trial figure is worked out with. */
  assumptions?: Assumptions | null;
  /** Saves the calculator's figures for every listing. False when the list could not be read again afterwards. */
  onAssumptions?: (next: Assumptions) => Promise<boolean>;
  /** Writes what a status holds. Without it the verdict card has only the buttons. */
  onDetails?: (body: ListingPatch) => Promise<unknown> | void;
  /** Writes viewings and deadlines. Without it the Visit tab holds only the files. */
  events?: EventActions;
  /** Writes the banks' financing offers. */
  offers?: OfferActions;
  /** Reads and writes the viewing checklist. */
  checklist?: ChecklistApi;
  landPending: boolean;
  landMiss: boolean;
  /** The read that fills what the list leaves out failed. */
  detailFailed?: boolean;
  onRetryDetail?: () => void;
  onRetryLookups?: () => Promise<void>;
  aiConfigured?: boolean;
  onExtractAi?: () => Promise<void>;
  onLoadInquiry?: (useLlm?: boolean) => Promise<DueDiligenceInquiry>;
  /** Changes this listing's own files. An upload may call it after the page is gone. */
  onFiles: (change: (files: Attachment[]) => Attachment[]) => void;
  /** The owner's Mietspiegel tables, for the features of a home. */
  rentIndexes?: RentIndex[];
  /** Every saved listing, to name the ones that are the same home. */
  others?: DeskListing[];
  /** Links and unlinks listings of the same home. Without it nothing about that is shown. */
  duplicates?: DuplicateActions;
};

export function ListingPage({ row, tab, onTab, aiConfigured = false, ...props }: ListingPageProps) {
  const [inquiry, setInquiry] = useState<DueDiligenceInquiry | null>(null);
  // The calculator's figures live on the page too, so a trial outlives a change of tab. Null is none.
  const [trial, setTrial] = useState<Trial | null>(null);
  // What is typed into the estimate and not saved, for the same reason.
  const [estimate, setEstimate] = useState<EstimateDraft>({});
  // A fact of the listing that the estimate asks for. It is corrected on the Property tab.
  const [fact, setFact] = useState<string | null>(null);
  // The summary to print: whose it is, and which time it was asked for.
  const [print, setPrint] = useState<{ id: string; run: number } | null>(null);
  const article = useRef<HTMLElement>(null);
  const { listing } = row;
  // The savers live on the page, so a save and what it shows outlive a change of tab.
  const status = useAutoSave({ value: row.status, save: async (next) => void (await props.onStatus(next)) });
  const notes = useAutoSave({ value: row.notes, save: async (next) => void (await props.onNotes(next)), keepOnFailure: () => true });
  const point = useAutoSave<Point | null>({
    value:
      listing.latitude != null && listing.longitude != null
        ? { latitude: listing.latitude, longitude: listing.longitude, approximate: listing.locationPrecision === "approximate" }
        : null,
    isEqual: samePoint,
    save: async (next) => {
      if (!next) await props.onClearPoint();
      else await props.onSetPoint(next.latitude, next.longitude);
    },
    canUndo: restorable,
  });
  const shownRow = { ...row, status: status.value };
  const facts = [
    [listing.district, listing.city, listing.postalCode].filter(Boolean).join(", ") || t("detail.noPlace"),
    listing.street,
    listing.livingAreaM2 ? area(listing.livingAreaM2) : null,
    listing.rooms ? t("detail.rooms", { rooms: num(listing.rooms, 1) }) : null,
    listing.floor,
    listing.yearBuilt ? t("detail.built", { year: listing.yearBuilt }) : null,
  ].filter(Boolean);

  const questions = props.onLoadInquiry ? (
    <Questions row={row} aiConfigured={aiConfigured} onLoadInquiry={props.onLoadInquiry} inquiry={inquiry} onInquiry={setInquiry} />
  ) : null;
  const visit = visitTab(shownRow, props.onFiles, props.events, () => status.change("visit"), props.checklist, questions, props.onFillNotes);
  const entries: [string, ReactNode][] = [
    ["overview", <Overview row={row} notes={notes.value} onNotes={notes.change} />],
    ["costs", <CostsTab row={row} assumptions={props.assumptions ?? null} trial={trial} onTrial={setTrial} onKeep={props.onAssumptions} onPatch={props.onCorrect} offers={props.offers} />],
    ["property", <Property row={row} states={props.states} onCorrect={props.onCorrect} />],
    ["text", hasSellerText(row) ? <SellerText row={row} aiConfigured={aiConfigured} onExtractAi={props.onExtractAi} /> : null],
    ["visit", visit],
    ["location", <Location row={row} point={point.value} onPoint={point.change} onPlace={props.onPlace} onRetryLookups={props.onRetryLookups} landPending={props.landPending} landMiss={props.landMiss} onRetryLand={props.onRetryDetail} />],
    [
      "value",
      <Value
        row={row}
        rentIndexes={props.rentIndexes}
        draft={estimate}
        onDraft={setEstimate}
        onSave={props.onCorrect}
        onFill={props.onFillEstimate}
        onFact={(name) => {
          setFact(name);
          onTab("property");
        }}
      />,
    ],
    ["history", hasHistory(row) ? <History row={row} /> : null],
  ];
  const kind = listingKind(listing);
  const tabName = (id: TabId) => {
    if (id === "costs" && kind === "multi") return t("listing.tab.costsReturn");
    if (id === "property" && kind === "plot") return t("listing.tab.plot");
    if (id === "text" && kind === "rent") return t("listing.tab.landlordText");
    return t(`listing.tab.${id}`);
  };
  const tabs: Tab[] = entries
    .filter(([, content]) => content != null)
    .map(([id, content]) => ({
      id,
      // The blocks of a tab head themselves with h3; this is the level between them and the title.
      content: (
        <>
          <h2 className="ui-hidden">{tabName(id as TabId)}</h2>
          {content}
        </>
      ),
      label:
        id === "costs" && trial ? (
          <>
            {tabName("costs")}
            <span className="lp-trying" aria-hidden="true">
              {" •"}
            </span>
            <span className="ui-hidden">, {t("calc.trying")}</span>
          </>
        ) : (
          tabName(id as TabId)
        ),
    }));
  // A purchase of a building. Until the detail response is there the facts read from the description are missing.
  const printable = (kind === "home" || kind === "multi") && row.analysisInputs != null;
  // The questions were a tab of their own once. Their address opens the Visit tab at their section.
  const asked = tab === "questions";
  const shown = asked ? "visit" : tabs.some((item) => item.id === tab) ? tab! : "overview";
  const scrollToQuestions = () => article.current?.querySelector(".lp-questions")?.scrollIntoView?.();
  useEffect(() => {
    if (!asked) return;
    // As below: the tab's content mounts after this effect.
    const timer = setTimeout(scrollToQuestions);
    return () => clearTimeout(timer);
  }, [asked]);
  // Asked again, the address stays the same, so the page is scrolled from here.
  const openQuestions = () => (asked ? scrollToQuestions() : onTab("questions"));
  useEffect(() => {
    if (!fact || shown !== "property") return;
    // The tab's content mounts after this effect, so the field is there a task later.
    const timer = setTimeout(() => {
      article.current?.querySelector<HTMLElement>(`[name="${fact}"]`)?.focus();
      setFact(null);
    });
    return () => clearTimeout(timer);
  }, [fact, shown]);

  return (
    <article className="detail listing-page" ref={article}>
      <div className="lp-top">
        <button className="quiet lp-back" type="button" onClick={props.onBack}>
          {t("listing.back", { status: statusLabel(status.value, kind === "rent") })}
        </button>
        <RemoveMenu
          key={row.id}
          row={shownRow}
          onPass={() => status.change("pass")}
          onRemove={props.onRemove}
          onOffline={props.onOffline}
          onPrint={printable ? () => setPrint((last) => ({ id: row.id, run: (last?.run ?? 0) + 1 })) : undefined}
        />
      </div>
      {row.offlineSince ? (
        <OfflineBanner
          since={row.offlineSince}
          onPass={
            status.value === "pass"
              ? undefined
              : () => {
                  // The button goes with the press, so the keyboard stays at the top of the page.
                  article.current?.querySelector<HTMLElement>(".lp-back")?.focus();
                  status.change("pass");
                }
          }
        />
      ) : null}
      <header className="lp-header">
        <p className="kicker">
          {listing.offer === "buy" ? t("offer.buy") : t("offer.rent")} · {propertyLabel(listing.propertyType)}
        </p>
        <h1>{listing.title}</h1>
        <p className="meta">
          {facts.join(" · ")}
          {listing.sourceUrl ? (
            <>
              {" · "}
              <a href={listing.sourceUrl} target="_blank" rel="noreferrer">
                {t("detail.openListing")}
              </a>
            </>
          ) : null}
        </p>
      </header>
      <div className="lp-lead">
        <Gallery row={row} part="cover" />
        <VerdictCard
          row={shownRow}
          budgetEur={props.budgetEur ?? null}
          onStatus={status.change}
          onQuestions={openQuestions}
          onAsk={props.onAsk}
          details={
            props.onDetails ? (
              <StatusDetails
                row={shownRow}
                notes={notes.value}
                assumptions={props.assumptions ?? null}
                onPatch={async (body) => void (await props.onDetails!(body))}
                onVisit={props.events ? () => onTab("visit") : undefined}
              />
            ) : null
          }
        />
      </div>
      <ListingViewer key={row.id} row={row} />
      {props.duplicates ? <Duplicates row={row} others={props.others ?? []} actions={props.duplicates} /> : null}
      {props.detailFailed ? <Failed compact title={t("load.details")} onRetry={() => props.onRetryDetail?.()} /> : null}
      <Tabs
        className="lp-tabs"
        label={t("listing.sections")}
        tabs={tabs}
        value={shown}
        onValueChange={(next) => onTab(next === "overview" ? undefined : next)}
      />
      <Comments row={row} />
      <div className="lp-actions">
        <button className="lp-accent" type="button" onClick={openQuestions}>
          {t("inquiry.title")}
        </button>
        <button className="quiet" type="button" onClick={(event) => props.onAsk(event.currentTarget)}>
          {t("nav.askAssistant")}
        </button>
      </div>
      {printable && print?.id === row.id ? (
        <PrintSummary key={`${row.id}-${print.run}`} row={row} assumptions={props.assumptions ?? null} trial={trial} onDone={() => setPrint(null)} />
      ) : null}
    </article>
  );
}

type TabId = "overview" | "costs" | "property" | "text" | "visit" | "location" | "value" | "history";
