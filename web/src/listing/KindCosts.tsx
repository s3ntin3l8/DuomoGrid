import type { ReactNode } from "react";
import type { Assumptions, DeskListing, ListingPatch } from "../api";
import { eur, num, withPercent } from "../format";
import { handMade } from "../handMade";
import { t } from "../i18n";
import { LimitBar } from "../ui/LimitBar";
import { BuildProject } from "./BuildProject";
import { HeatingInFee } from "./HeatingInFee";
import { cashToMoveIn, Line, rentInSub, reserveText, stated } from "./parts";
import { loanParts } from "./secondLoan";
import { multiRunning } from "./running";
import { Units } from "./Units";
import "./calc.css";
import { shownFlag } from "../analysisText";

/** The Costs tab of a rental, a plot and a multi-family house. A figure the response does not carry gets no line. */

type Entry = { label: string; value: number | null | undefined; note?: string | null; text?: (value: number) => string };
type Known = Entry & { value: number };

const present = (entries: Entry[]) => entries.filter((entry): entry is Known => entry.value != null);
const minus = (value: number) => (value === 0 ? eur(0) : `−${eur(Math.abs(value))}`);
const perMonth = (value: number) => t("detail.perMonth", { amount: eur(value) });
const sum = (values: (number | null | undefined)[]) => {
  const known = values.filter((value): value is number => value != null);
  return known.length ? known.reduce((total, value) => total + value, 0) : null;
};

function EntryLine({ entry, total }: { entry: Known; total?: boolean }) {
  const label = entry.note ? (
    <>
      {entry.label}
      <span className="calc-note"> {entry.note}</span>
    </>
  ) : (
    entry.label
  );
  return <Line label={label} value={(entry.text ?? eur)(entry.value)} total={total} />;
}

/** A block with its lines and totals. With nothing to show it is not there at all. */
function Block({ title, note, entries, totals = [], children }: { title: string; note?: string; entries: Entry[]; totals?: Entry[]; children?: ReactNode }) {
  const lines = present(entries);
  const sums = present(totals);
  if (!lines.length && !sums.length) return null;
  return (
    <section className="block">
      <h3>{title}</h3>
      {note ? <p className="note">{note}</p> : null}
      <dl>
        {lines.map((entry) => (
          <EntryLine key={entry.label} entry={entry} />
        ))}
        {sums.map((entry) => (
          <EntryLine key={entry.label} entry={entry} total />
        ))}
      </dl>
      {children}
    </section>
  );
}

/** The dark band above the blocks. */
function Band({ figures }: { figures: (Entry & { sub?: string | null })[] }) {
  const shown = figures.filter((figure): figure is Known & { sub?: string | null } => figure.value != null);
  if (!shown.length) return null;
  return (
    <div className="calc-band">
      <dl>
        {shown.map((figure) => (
          <div key={figure.label}>
            <dt>{figure.label}</dt>
            <dd>{(figure.text ?? eur)(figure.value)}</dd>
            {figure.sub ? <dd className="calc-sub">{figure.sub}</dd> : null}
          </div>
        ))}
      </dl>
    </div>
  );
}

function contractText(contract: string | null): string | null {
  if (contract === "open" || contract === "fixed" || contract === "stepped" || contract === "indexed") return t(`contract.${contract}`);
  return contract;
}

export function RentCosts({ row, budget }: { row: DeskListing; budget: number | null }) {
  const { listing, analysis, rentComparison } = row;
  const cold = stated(row).coldRentEur ?? listing.priceEur;
  const warm = listing.warmRentEur;
  // A warm rent says what comes on top. Without one, only the single parts that are known are listed.
  const extras: Entry[] =
    warm != null && cold != null
      ? [{ label: t("kind.extras"), note: t("kind.advance"), value: warm > cold ? warm - cold : null }]
      : [
          { label: t("kind.serviceCharges"), note: t("calc.stated"), value: stated(row).condoFeeEur },
          { label: t("calc.heating"), note: t("calc.estimated"), value: analysis.monthlyHeating },
        ];
  const extraSum = sum(extras.map((entry) => entry.value));
  const total = warm ?? (extraSum == null ? null : sum([cold, extraSum]));
  const contract = contractText(listing.rentContract);
  return (
    <div className="calc">
      <Band
        figures={[
          { label: t("detail.warmRent"), value: warm },
          { label: t("kind.cashToMoveIn"), value: cashToMoveIn(listing) },
        ]}
      />
      <div className="calc-cols">
        <div className="calc-col">
          <Block
            title={t("kind.eachMonth")}
            note={t("kind.eachMonthNote")}
            entries={[{ label: t("detail.coldRent"), value: cold }, ...extras]}
            totals={[{ label: warm != null ? t("detail.warmRent") : t("detail.knownSoFar"), value: total }]}
          >
            {contract ? (
              <p className="note">
                {t("detail.contract")}
                {": "}
                {contract}
              </p>
            ) : null}
            {budget != null && cold != null ? (
              <LimitBar
                className="calc-limit"
                first={{ label: t("detail.coldRent"), value: cold, partial: warm == null }}
                second={extraSum == null ? undefined : { label: t("kind.extras"), value: extraSum }}
                limit={budget}
              />
            ) : null}
          </Block>
        </div>
        <div className="calc-col">
          <Block
            title={t("kind.moveIn")}
            note={t("kind.moveInNote")}
            entries={[
              { label: t("detail.deposit"), value: listing.depositEur },
              { label: t("kind.firstMonth"), value: warm },
            ]}
            totals={[{ label: t("kind.cashToMoveIn"), value: cashToMoveIn(listing) }]}
          />
          <SimilarHomeBlock row={row} comparison={rentComparison} />
        </div>
      </div>
    </div>
  );
}

/** Buying a home like this rental against renting it. */
function SimilarHomeBlock({ row, comparison }: { row: DeskListing; comparison: DeskListing["rentComparison"] }) {
  const home = comparison?.similarHome;
  const horizon = comparison?.horizon;
  if (!home || !horizon) return null;
  const { livingAreaM2, city } = row.listing;
  const years = num(horizon.horizonYears);
  const buying = horizon.buyAdvantageEur >= 0;
  return (
    <section className="block">
      <h3>{t("kind.rentOrBuy")}</h3>
      <p className="note">{t("kind.similarHome", { area: num(livingAreaM2, Number.isInteger(livingAreaM2) ? 0 : 1), city })}</p>
      <dl>
        <Line
          label={
            <>
              {t("kind.buyingSimilar")}
              <span className="calc-note">
                {" "}
                {t(home.saleCount === 1 ? "kind.estimateOne" : "kind.estimate", {
                  price: eur(home.priceEur),
                  perM2: eur(home.medianEurPerM2),
                  count: home.saleCount,
                })}
              </span>
            </>
          }
          value={perMonth(home.monthlyEur)}
        />
        <Line label={t("kind.rentingThis")} value={perMonth(home.coldRentEur)} />
        <Line label={t("kind.cashTiedUp")} value={eur(home.cashTiedUpEur)} />
      </dl>
      <p>
        <strong>
          {t(buying ? "kind.buyingWins" : "kind.rentingWins", { years, advantage: eur(Math.abs(horizon.buyAdvantageEur)) })}
        </strong>
      </p>
      <p className="note">{t("kind.similarNote")}</p>
    </section>
  );
}

/** Tax, notary, land register, commission and any parking bought along. */
function buyingEntries({ analysis }: DeskListing): Entry[] {
  const percent = (value: number | null, digits: number) => (value == null ? null : withPercent(num(value, digits)));
  return [
    {
      label: t("detail.transferTax"),
      note: [percent(analysis.transferTaxPercent, 1), analysis.stateName].filter(Boolean).join(" · "),
      value: analysis.transferTaxEur,
    },
    { label: t("detail.notary"), value: analysis.notaryEur },
    { label: t("detail.landRegister"), value: analysis.registerEur },
    {
      label: t("detail.commission"),
      note: [percent(analysis.commissionPercent, 2), analysis.commissionAssumed ? t("calc.assumed") : t("calc.stated")].filter(Boolean).join(" · "),
      value: analysis.commissionEur,
    },
  ];
}

function parkingEntry({ analysis }: DeskListing): Entry {
  return {
    label: t("detail.parking", { spaces: analysis.parkingSpaces ?? "", unit: eur(analysis.parkingUnitEur) }),
    note: t("calc.parkingNotCost"),
    value: analysis.parkingEur,
  };
}

/** The renovation budget, which carries no tax or fees. */
function worksEntry({ analysis }: DeskListing): Entry {
  return { label: t("renovation.line"), note: t("renovation.noFees"), value: analysis.worksEur };
}

/** The loan, and what it looks like once the fixed rate ends. */
function loanEntries({ analysis }: DeskListing, secondLabel?: string | null): Entry[] {
  const years = analysis.fixedYears;
  const free = analysis.debtFreeAfterYears;
  return [
    { label: t("detail.equity"), value: analysis.equityEur },
    { label: t("detail.loan"), value: analysis.loanEur },
    ...loanParts(analysis, secondLabel).map((part): Entry => ({ label: part.label, note: part.note, value: part.monthlyEur, text: perMonth })),
    { label: t("calc.loanPayment"), value: analysis.monthlyDebt, text: perMonth },
    { label: t("detail.specialRepayment"), value: free == null ? null : analysis.specialRepaymentEurYear },
    { label: t("detail.stillOwed", { years: num(years, Number.isInteger(years) ? 0 : 1) }), value: analysis.remainingDebtEur },
    { label: t("detail.paidOffAfter"), value: free, text: (value) => t("detail.afterYears", { years: num(value, Number.isInteger(value) ? 0 : 1) }) },
    { label: t("detail.refinance1"), value: analysis.refinanceMonthlyPlus1Eur, text: perMonth },
    { label: t("detail.refinance2"), value: analysis.refinanceMonthlyPlus2Eur, text: perMonth },
  ];
}

type PlotProps = { row: DeskListing; assumptions: Assumptions | null; onPatch?: (body: ListingPatch) => Promise<unknown> | void };

export function PlotCosts({ row, assumptions, onPatch }: PlotProps) {
  const { listing, analysis } = row;
  const totalLabel = analysis.worksEur != null ? t("renovation.landWith") : t("kind.landTotal");
  const open = analysis.flags.filter((flag) => flag.severity === "bad" || flag.severity === "warn");
  return (
    <div className="calc">
      <Band
        figures={[
          { label: totalLabel, value: analysis.cashToCloseEur, sub: reserveText(analysis) },
          { label: t("calc.loanPayment"), value: analysis.monthlyDebt, text: perMonth },
        ]}
      />
      <div className="calc-cols">
        <div className="calc-col">
          <Block
            title={t("kind.buyingLand")}
            note={t("calc.buyingNote")}
            entries={[{ label: t("detail.price"), value: listing.priceEur }, parkingEntry(row), ...buyingEntries(row), worksEntry(row)]}
            totals={[{ label: totalLabel, value: analysis.cashToCloseEur }]}
          />
          <Block
            title={t("kind.financingLand")}
            note={t("kind.onAssumptions")}
            entries={[...loanEntries(row, assumptions?.secondLoanLabel), { label: t("detail.groundRent"), value: stated(row).leasehold ? stated(row).groundRentEur : null, text: perMonth }]}
          >
            <p className="note">{t("kind.landAlone")}</p>
          </Block>
        </div>
        <div className="calc-col">
          <BuildProject key={row.id} row={row} assumptions={assumptions} onPatch={onPatch} />
          {open.length > 0 ? (
            <section className="block">
              <h3>{t("kind.decides")}</h3>
              <ul className="flags">
                {open.map((flag) => {
                  const { title, detail } = shownFlag(flag);
                  return (
                    <li key={flag.title} className={flag.severity}>
                      <strong>{title}</strong>
                      <span>{detail}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function MultiCosts({ row, budget, secondLabel, onPatch }: { row: DeskListing; budget: number | null; secondLabel?: string | null; onPatch?: (body: ListingPatch) => Promise<unknown> | void }) {
  const { analysis } = row;
  const running: Entry[] = multiRunning(row);
  const runningSum = analysis.monthlyRunning ?? sum(running.map((entry) => entry.value));
  const runningLabel = analysis.monthlyRunning != null ? t("calc.runningTotal") : t("calc.runningKnown");
  const goingOut = analysis.monthlyDebt == null || analysis.monthlyRunning == null ? null : analysis.monthlyDebt + analysis.monthlyRunning;
  const after = analysis.monthlyAfterRentEur;
  const resultLabel = after != null && after < 0 ? t("kind.fromPocket") : t("kind.leftOver");
  const resultText = (value: number) => (value < 0 ? minus(value) : eur(value));
  const rent = analysis.monthlyRentEur;
  const share = analysis.monthlyOwnShareEur;
  const netYieldText = analysis.netYield == null ? null : withPercent(num(analysis.netYield, 1));
  const wholeBuilding = analysis.monthlyTotal ?? analysis.monthlyPartial;
  const shortfall =
    analysis.equityCoversCosts === false && analysis.extraEur != null && analysis.equityEur != null ? analysis.extraEur - analysis.equityEur : null;
  const yieldText = analysis.grossYield == null ? null : withPercent(num(analysis.grossYield, 1));
  return (
    <div className="calc">
      <Band
        figures={[
          { label: t("kind.rentIn"), value: rent, sub: rentInSub(row) },
          { label: t("kind.goingOut"), value: goingOut, sub: t("kind.goingOutSub") },
          share == null
            ? { label: resultLabel, value: after, text: resultText }
            : { label: t("kind.ownShare"), value: share, sub: budget == null ? undefined : t("listing.limit", { amount: eur(budget) }) },
          { label: t("detail.cashToClose"), value: analysis.cashToCloseEur, sub: reserveText(analysis) },
        ]}
      />
      <div className="calc-cols">
        <div className="calc-col">
          <Block
            title={t("calc.buying")}
            note={t("calc.buyingNote")}
            entries={[...buyingEntries(row), parkingEntry(row)]}
            totals={[{ label: t("calc.buyingTotal"), value: analysis.extraEur }]}
          >
            {analysis.worksEur != null ? (
              <dl>
                <EntryLine entry={worksEntry(row) as Known} />
              </dl>
            ) : null}
          </Block>
          <Block title={t("calc.financing")} note={t("kind.onAssumptions")} entries={loanEntries(row, secondLabel)}>
            {shortfall != null && shortfall > 0 ? <p className="note">{t("kind.shortfall", { amount: eur(shortfall) })}</p> : null}
          </Block>
          <Block
            title={t("calc.running")}
            note={t("kind.runningNoHeating")}
            entries={running}
            totals={[{ label: runningLabel, value: runningSum }]}
          >
            <dl>
              {analysis.heatingCountedInCondoFee ? (
                <Line label={t("detail.heatingEstimate")} value={t("calc.inCondoFee")} />
              ) : analysis.monthlyHeating != null ? (
                <Line label={t("detail.heatingEstimate")} value={eur(analysis.monthlyHeating)} />
              ) : null}
              {wholeBuilding != null ? (
                <Line
                  label={analysis.monthlyTotal != null ? t("detail.wholeBuilding") : t("detail.wholeBuildingKnown")}
                  value={eur(wholeBuilding)}
                  total
                />
              ) : null}
            </dl>
            {onPatch ? <HeatingInFee key={row.id} row={row} onPatch={onPatch} /> : null}
            {rent == null ? <p className="note">{t(handMade(row.listing) ? "add.noRentNote" : "detail.wholeNoRentNote")}</p> : null}
          </Block>
        </div>
        <div className="calc-col">
          {rent != null || yieldText != null ? (
            <section className="block">
              <h3>{t("kind.inOut")}</h3>
              <p className="note">{t("kind.inOutNote")}</p>
              <dl>
                {rent != null ? (
                  <>
                    <Line label={t("detail.coldRent")} value={`+${eur(rent)}`} />
                    {analysis.monthlyDebt != null ? <Line label={t("calc.loanPayment")} value={minus(analysis.monthlyDebt)} /> : null}
                    {runningSum != null ? <Line label={runningLabel} value={minus(runningSum)} /> : null}
                    {after != null ? <Line label={resultLabel} value={resultText(after)} total /> : null}
                  </>
                ) : null}
                {yieldText != null ? (
                  <Line
                    label={
                      <>
                        {t("kind.grossYield")}
                        <span className="calc-note"> {t("kind.yieldSub")}</span>
                      </>
                    }
                    value={yieldText}
                  />
                ) : null}
                {netYieldText != null ? (
                  <Line
                    label={
                      <>
                        {t("kind.netYield")}
                        <span className="calc-note"> {t("kind.netYieldSub")}</span>
                      </>
                    }
                    value={netYieldText}
                  />
                ) : null}
              </dl>
              {rent != null ? <p className="note">{t("detail.wholeRentNote")}</p> : null}
            </section>
          ) : null}
          <Units key={row.id} row={row} onPatch={onPatch} />
        </div>
      </div>
    </div>
  );
}
