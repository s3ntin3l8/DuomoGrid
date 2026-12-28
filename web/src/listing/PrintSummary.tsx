import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Assumptions, DeskListing } from "../api";
import { area, eur, num, propertyLabel, upTo, when, withPercent } from "../format";
import { followImage, type Shown } from "../images";
import { t } from "../i18n";
import { DeskToken } from "../StoredImage";
import { termYearsToRepayment, trialAssumptions, tryNumbers, type Trial } from "../whatIf";
import { loanParts } from "./secondLoan";
import { heatingText, listingKind, money, stated } from "./parts";
import { homeRunning, multiRunning } from "./running";
import "./print.css";
import { shownFlag } from "../analysisText";

/** How long the print dialog waits for the cover photo. */
const PHOTO_WAIT_MS = 4000;

type Props = {
  row: DeskListing;
  assumptions: Assumptions | null;
  /** The calculator's figures. They are printed when they are active. */
  trial: Trial | null;
  onDone: () => void;
};

/**
 * One A4 page about a purchase. It is in the document only for printing: `print.css` hides it on the screen and hides
 * everything else on paper. It opens the print dialog once the cover photo is there.
 */
export function PrintSummary({ row, assumptions, trial, onDone }: Props) {
  const photo = row.listing.images.find((image) => image.kind === "photo") ?? (row.coverUrl ? { url: row.coverUrl, copyPath: row.coverCopyPath } : null);
  const [ready, setReady] = useState(!photo);
  const printed = useRef(false);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setReady(true), PHOTO_WAIT_MS);
    return () => clearTimeout(timer);
  }, [ready]);

  useEffect(() => {
    if (!ready || printed.current) return;
    const timer = setTimeout(() => {
      printed.current = true;
      window.print();
    });
    return () => clearTimeout(timer);
  }, [ready]);

  // Not on `afterprint`: a browser may send it while its print sheet is still reading the page. The next thing done on
  // the screen is safe, and a later Ctrl+P then prints the screen again.
  useEffect(() => {
    const leave = () => {
      if (printed.current) done.current();
    };
    window.addEventListener("pointerdown", leave, true);
    window.addEventListener("keydown", leave, true);
    return () => {
      window.removeEventListener("pointerdown", leave, true);
      window.removeEventListener("keydown", leave, true);
    };
  }, []);

  return createPortal(
    <Page row={row} assumptions={assumptions} trial={trial} photo={photo ? <Cover image={photo} onSettled={() => setReady(true)} /> : null} />,
    document.body,
  );
}

/** Loaded at once: `StoredImage` waits until it is in view, which a page hidden on the screen never is. */
function Cover({ image, onSettled }: { image: { url: string; copyPath: string | null }; onSettled: () => void }) {
  const token = useContext(DeskToken);
  const [shown, setShown] = useState<Shown>("loading");
  const follow = useRef<ReturnType<typeof followImage> | null>(null);
  const { url, copyPath } = image;
  useEffect(() => {
    follow.current = followImage({ url, copyPath }, token, setShown);
    return () => follow.current?.release();
  }, [url, copyPath, token]);
  const gone = shown === "gone";
  useEffect(() => {
    if (gone) onSettled();
  }, [gone, onSettled]);
  if (typeof shown === "string") return null;
  return <img className="ps-photo" src={shown.src} alt="" referrerPolicy={shown.portal ? "no-referrer" : undefined} onLoad={onSettled} onError={() => follow.current?.broken()} />;
}

type Entry = [label: string, value: string, total?: boolean];

function Section({ title, entries }: { title: string; entries: Entry[] }) {
  return (
    <section>
      <h2>{title}</h2>
      <table>
        <tbody>
          {/* By position: without assumptions two lines can read the same. */}
          {entries.map(([label, value, total], index) => (
            <tr key={index} className={total ? "ps-total" : undefined}>
              <th scope="row">{label}</th>
              <td>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const notStated = () => t("ui.limit.notStated");
const percent = (value: number, digits = 2) => withPercent(upTo(value, digits));
const perMonth = (value: number | null) => (value == null ? notStated() : t("print.perMonth", { amount: eur(value) }));
const years = (value: number) => num(value, Number.isInteger(value) ? 0 : 1);

function propertyEntries(row: DeskListing): Entry[] {
  const { listing } = row;
  const facts = stated(row);
  const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(", ") || notStated();
  const renovated = row.descriptionFindings?.renovatedYear;
  // A house without a Hausgeld has no condo fee, which is not an unknown one.
  const noCondoFee = listing.propertyType !== "apartment" && facts.condoFeeEur == null;
  return [
    [t("print.kind"), join(propertyLabel(listing.propertyType), listing.floor)],
    [t("print.livingArea"), join(listing.livingAreaM2 == null ? null : area(listing.livingAreaM2), listing.rooms == null ? null : t("detail.rooms", { rooms: upTo(listing.rooms, 1) }))],
    [t("print.built"), join(listing.yearBuilt == null ? null : String(listing.yearBuilt), renovated ? t("print.renovated", { year: renovated }) : null)],
    [
      t("detail.energy"),
      join(
        facts.energyClass ? t("detail.energyClass", { class: facts.energyClass }) : null,
        facts.energyKwh == null ? null : t("print.kwh", { value: num(facts.energyKwh) }),
        heatingText(listing) || facts.energySource || null,
      ),
    ],
    ...(noCondoFee ? [] : [[t("detail.condoFee"), perMonth(facts.condoFeeEur ?? null)] as Entry]),
  ];
}

function Page({ row, assumptions, trial, photo }: Omit<Props, "onDone"> & { photo: ReactNode }) {
  const { listing } = row;
  const multi = listingKind(listing) === "multi";
  // The same choice as the Costs tab makes: the trial's figures when there is one, else the server's.
  const tried = trial && assumptions && !multi ? tryNumbers(row, assumptions, trial) : null;
  const analysis = tried ?? row.analysis;

  const next = assumptions ? trialAssumptions(assumptions, tried ? trial! : {}) : null;
  const repayment = assumptions ? ((tried ? trial!.repaymentPercent : undefined) ?? termYearsToRepayment(assumptions.interestPercent, assumptions.termYears)) : null;
  const faster = assumptions && repayment != null && analysis.loanEur ? tryNumbers(row, assumptions, { ...(tried ? trial : {}), repaymentPercent: repayment + 1 }) : null;

  const base = listing.priceEur == null ? null : listing.priceEur + (analysis.parkingEur ?? 0);
  const loanToValue = base && analysis.loanEur != null ? (analysis.loanEur / base) * 100 : null;
  const towardsPrice = analysis.equityEur == null || analysis.extraEur == null ? null : Math.max(0, analysis.equityEur - analysis.extraEur);
  const notary = analysis.notaryEur == null || analysis.registerEur == null ? null : analysis.notaryEur + analysis.registerEur;

  const home = multi ? null : homeRunning(row, row.analysisInputs!.listing, analysis);
  const running = home ? home.lines : multiRunning(row);
  const monthly = analysis.monthlyTotal ?? analysis.monthlyPartial;
  const complete = analysis.monthlyTotal != null && !home?.groundUnknown;
  let allIn: string;
  if (multi) allIn = complete ? t("detail.wholeBuilding") : t("detail.wholeBuildingKnown");
  else allIn = complete ? t("print.allIn") : t("print.allInKnown");

  const fixedYears = analysis.fixedYears == null ? null : years(analysis.fixedYears);
  const paidOff = analysis.remainingDebtEur === 0;
  const owed = (value: number | null | undefined, rate: number | null): Entry => {
    const label = fixedYears == null ? t("print.owed") : t("detail.stillOwed", { years: fixedYears });
    return [rate == null ? label : t("print.atRepayment", { label, repayment: percent(rate, 1) }), money(value)];
  };
  const terms: Entry[] = [
    [
      repayment == null ? t("print.repaymentHigher") : t("print.repaymentInstead", { higher: percent(repayment + 1, 1), current: percent(repayment, 1) }),
      perMonth(faster?.monthlyDebt ?? null),
    ],
    owed(analysis.remainingDebtEur, repayment),
    owed(faster?.remainingDebtEur, repayment == null ? null : repayment + 1),
    [
      fixedYears == null ? t("print.interestHigher") : t("print.interestHigherAfter", { years: fixedYears }),
      paidOff ? t("print.paidOff") : perMonth(analysis.refinanceMonthlyPlus1Eur),
    ],
  ];
  const flags = analysis.flags.filter((flag) => flag.severity === "bad" || flag.severity === "warn");

  const place = [listing.street, [listing.postalCode, [listing.city, listing.district].filter(Boolean).join("-")].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const savedAt = row.observations.reduce((latest, seen) => (seen.seenAt > latest ? seen.seenAt : latest), row.createdAt);

  return (
    <article className="print-summary">
      <header>
        <div>
          <p className="ps-kicker">{t("print.title", { date: when(new Date().toISOString()) })}</p>
          <h1>{listing.title}</h1>
          <p>{place || t("detail.noPlace")}</p>
        </div>
        <span className="ps-brand">{t("app.name")}</span>
      </header>
      <div className="ps-lead">
        {photo}
        <Section title={t("print.property")} entries={propertyEntries(row)} />
      </div>
      <div className="ps-cols">
        <Section
          title={t("print.buying")}
          entries={[
            [t("print.askingPrice"), money(listing.priceEur)],
            ...(analysis.parkingEur == null
              ? []
              : [[t("detail.parking", { spaces: analysis.parkingSpaces ?? "", unit: eur(analysis.parkingUnitEur) }), eur(analysis.parkingEur)] as Entry]),
            [
              analysis.transferTaxPercent == null ? t("print.transferTax") : `${t("print.transferTax")}, ${percent(analysis.transferTaxPercent)}`,
              money(analysis.transferTaxEur),
            ],
            [assumptions ? `${t("print.notary")}, ${percent(assumptions.notaryPercent + assumptions.registerPercent)}` : t("print.notary"), money(notary)],
            [
              analysis.commissionPercent == null
                ? t("print.commission")
                : `${t("print.commission")}, ${percent(analysis.commissionPercent)}${analysis.commissionAssumed ? ` (${t("calc.assumed")})` : ""}`,
              money(analysis.commissionEur),
            ],
            ...(analysis.worksEur == null ? [] : [[t("renovation.line"), eur(analysis.worksEur)] as Entry]),
            [t("print.total"), money(analysis.cashToCloseEur), true],
          ]}
        />
        <Section
          title={t("print.financing")}
          entries={[
            [t("print.ownFunds"), money(analysis.equityEur)],
            [t("print.towardsPrice"), money(towardsPrice)],
            [t("detail.loan"), money(analysis.loanEur)],
            [t("print.loanToValue"), loanToValue == null ? notStated() : withPercent(num(loanToValue))],
            [t("print.fixedFor"), fixedYears == null ? notStated() : t("print.years", { years: fixedYears })],
            ...(analysis.debtFreeAfterYears == null
              ? []
              : [
                [t("detail.specialRepayment"), eur(analysis.specialRepaymentEurYear)] as Entry,
                [t("detail.paidOffAfter"), t("detail.afterYears", { years: years(analysis.debtFreeAfterYears) })] as Entry,
              ]),
            ...loanParts(analysis, assumptions?.secondLoanLabel).map((part): Entry => [`${part.label}, ${part.note}`, perMonth(part.monthlyEur)]),
            [
              // One rate and repayment would not describe two loans together.
              analysis.secondLoan
                ? t("calc.bothLoans")
                : next && repayment != null
                  ? t("print.paymentAt", { interest: percent(next.interestPercent), repayment: percent(repayment, 1) })
                  : t("calc.loanPayment"),
              perMonth(analysis.monthlyDebt),
              true,
            ],
          ]}
        />
      </div>
      <div className="ps-cols">
        <Section
          title={t("print.eachMonth")}
          entries={[
            [t("calc.loanPayment"), money(analysis.monthlyDebt)],
            ...running.map((line): Entry => [line.note === t("calc.estimated") ? `${line.label}, ${line.note}` : line.label, line.included ? t("calc.inCondoFee") : money(line.value)]),
            ...(multi
              ? [[t("detail.heatingEstimate"), analysis.heatingCountedInCondoFee ? t("calc.inCondoFee") : money(analysis.monthlyHeating)] as Entry]
              : []),
            [allIn, money(monthly), true],
          ]}
        />
        <Section title={t("print.ifTerms")} entries={terms} />
      </div>
      <section className="ps-open">
        <h2>{t("print.open")}</h2>
        {flags.length ? (
          <ol>
            {flags.map((flag) => (
              <li key={flag.title}>{shownFlag(flag).title}</li>
            ))}
          </ol>
        ) : (
          <p>{t("print.noneOpen")}</p>
        )}
      </section>
      <footer>
        <span>
          {t("print.foot", { date: when(savedAt) })}
          {tried ? ` ${t("print.footTrial")}` : ""}
        </span>
        <span>{t("print.page")}</span>
      </footer>
    </article>
  );
}
