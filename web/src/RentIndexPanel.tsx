/**
 * The Mietspiegel inside a listing's income value: the home's features, the server's calculation and what to know about
 * it. A choice is saved at once and the figures shown are the server's answer.
 */
import { useId, useState } from "react";
import type { ListingPatch, RentIndex, RentIndexEstimate } from "./api";
import { eur, propertyLabel } from "./format";
import { say, t } from "./i18n";
import {
  assumedWording,
  chosenOptions,
  expiredWording,
  filledIn,
  isAutomatic,
  outOfRange,
  rentLevelWording,
  withGroupChoice,
  type Reason,
  type RentIndexGroup,
} from "./rentIndexModel";
import { day, signedPercent } from "./RentIndexSettings";
import { Button } from "./ui/Button";
import { useAutoSave } from "./ui/useAutoSave";
import { useSaveToast } from "./ui/Toast";

type Home = { livingAreaM2: number | null; yearBuilt: number | null; propertyType: string };

export type RentIndexPanelProps = {
  estimate: RentIndexEstimate | null;
  indexes: RentIndex[];
  /** The option keys stored for this listing. */
  stored: string[];
  home: Home;
  /** The owner typed a rent, which goes before the index. */
  ownRent: boolean;
  onSave: (body: ListingPatch) => Promise<void>;
  /** Opens the field for the owner's own rent. */
  onOwnRent: () => void;
};

const sameKeys = (left: string[], right: string[]) => left.length === right.length && left.every((key) => right.includes(key));

export function RentIndexPanel(props: RentIndexPanelProps) {
  const { estimate, indexes, home } = props;
  if (!estimate) {
    // The index rents by the size of one flat, so a multi-family house has no use for one.
    return indexes.length && home.propertyType !== "multi" ? <Borrow {...props} /> : null;
  }
  return <Applied key={estimate.id} {...props} estimate={estimate} />;
}

function Borrow({ indexes, stored, onSave }: RentIndexPanelProps) {
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useSaveToast();
  const id = useId();

  function use() {
    const index = indexes.find((item) => item.id === picked);
    if (!index) return;
    setBusy(true);
    void onSave({ valuation: { rentIndex: { id: index.id, options: chosenOptions(index, stored) } } })
      .then(() => toast.saved())
      .catch(() => toast.failed({ retry: use }))
      .finally(() => setBusy(false));
  }

  return (
    <div className="rent-index">
      <div className="ui-field">
        <label className="ui-field-label" htmlFor={id}>
          {t("rentIndex.borrow")}
        </label>
        <select id={id} className="ui-field-input" value={picked} onChange={(event) => setPicked(event.target.value)}>
          <option value="">{t("rentIndex.borrowNone")}</option>
          {indexes.map((index) => (
            <option key={index.id} value={index.id}>
              {index.municipalities[0]}: {index.name}
            </option>
          ))}
        </select>
      </div>
      <div className="row-actions">
        <Button variant="quiet" disabled={busy || !picked} aria-busy={busy || undefined} onClick={use}>
          {t("rentIndex.use")}
        </Button>
      </div>
    </div>
  );
}

function Applied({ estimate, indexes, stored, home, ownRent, onSave, onOwnRent }: RentIndexPanelProps & { estimate: RentIndexEstimate }) {
  const index = indexes.find((item) => item.id === estimate.id);
  const toast = useSaveToast();
  const choice = useAutoSave<string[]>({
    value: index ? chosenOptions(index, stored) : stored,
    isEqual: sameKeys,
    save: async (options) => void (await onSave({ valuation: { rentIndex: { id: estimate.id, options } } })),
  });
  const level = rentLevelWording(estimate);
  const expired = expiredWording(estimate);
  // A multi-family house takes no index at all, whatever its area: the server's reason says so.
  const flat = home.propertyType !== "multi";
  const range = flat && index && estimate.value === null ? outOfRange(index, home.livingAreaM2) : null;

  function stop() {
    void onSave({ valuation: { rentIndex: null } })
      .then(() => toast.saved())
      .catch(() => toast.failed({ retry: stop }));
  }

  return (
    <div className="rent-index">
      <p>{t("rentIndex.from", { city: estimate.city, date: day(estimate.validUntil) })}</p>
      {expired ? <p className="estimate-weak">{t(expired)}</p> : null}
      {estimate.borrowed ? <p className="meta">{t("rentIndex.borrowed", { city: estimate.city })}</p> : null}
      {level ? <p className={estimate.rentLevel?.warning ? "estimate-weak" : "meta"}>{say(level)}</p> : null}
      {ownRent ? <p className="meta">{t("rentIndex.ownRent")}</p> : null}
      {(flat ? index?.groups : [])?.map((group) => (
        <Group key={group.key} group={group} estimate={estimate} home={home} chosen={choice.value} onChoose={choice.change} />
      ))}
      {estimate.value === null ? (
        <>
          <p className="estimate-weak">
            {range
              ? t(`rentIndex.${range}`, { min: index!.area.min, max: index!.area.max })
              : estimate.reason}
          </p>
          {range ? (
            <div className="row-actions">
              <Button variant="quiet" onClick={onOwnRent}>
                {t("rentIndex.enterOwn")}
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <dl className="estimate-steps" aria-label={t("rentIndex.result")}>
          <Line label={t("rentIndex.baseRent")} value={t("estimate.perM2", { amount: eur(estimate.baseEurPerM2, 2) })} />
          {estimate.percentages.map((entry) => (
            <Line key={entry.key} label={`${entry.groupLabel}: ${entry.label}`} value={signedPercent(entry.percent)} />
          ))}
          <Line total label={t("rentIndex.rent")} value={t("estimate.perM2", { amount: eur(estimate.value, 2) })} />
          <Line total label={t("rentIndex.monthly")} value={eur(estimate.monthlyEur)} />
          {estimate.spread ? (
            <Line
              label={t("rentIndex.spread")}
              value={t("estimate.perM2", {
                amount: t("estimate.range", { low: eur(estimate.spread.lowEurPerM2, 2), high: eur(estimate.spread.highEurPerM2, 2) }),
              })}
            />
          ) : null}
        </dl>
      )}
      {estimate.borrowed ? (
        <div className="row-actions">
          <Button variant="quiet" onClick={stop}>
            {t("rentIndex.stop")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Line({ label, value, total }: { label: string; value: string; total?: boolean }) {
  return (
    <div className={total ? "estimate-step total" : "estimate-step"}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

const reasonText = (reason: Reason) =>
  reason.kind === "year" ? t("rentIndex.reason.year", { year: reason.year }) : t("rentIndex.reason.type", { type: propertyLabel(reason.propertyType) });

function Group({
  group,
  estimate,
  home,
  chosen,
  onChoose,
}: {
  group: RentIndexGroup;
  estimate: RentIndexEstimate;
  home: Home;
  chosen: string[];
  onChoose: (next: string[]) => void;
}) {
  const manual = group.options.filter((option) => !isAutomatic(option));
  const filled = filledIn(group, estimate, home);
  const assumed = assumedWording(group, estimate, home);
  const label = (option: { label: string; percent: number }) => `${option.label} (${signedPercent(option.percent)})`;

  return (
    <fieldset className="rent-index-group">
      <legend>{group.label}</legend>
      {filled.map(({ option, reasons }) => (
        <p key={option.key} className="rent-index-filled">
          {label(option)} <span className="meta">{t("rentIndex.filledIn", { reason: reasons.map(reasonText).join(", ") })}</span>
        </p>
      ))}
      {group.choose === "one" && manual.length ? (
        <select
          aria-label={group.label}
          className="ui-field-input"
          value={manual.find((option) => chosen.includes(option.key))?.key ?? ""}
          onChange={(event) => onChoose(withGroupChoice(group, chosen, event.target.value ? [event.target.value] : []))}
        >
          <option value="">{t(manual.length < group.options.length ? "rentIndex.asListed" : "rentIndex.notChosen")}</option>
          {manual.map((option) => (
            <option key={option.key} value={option.key}>
              {label(option)}
            </option>
          ))}
        </select>
      ) : null}
      {group.choose === "any"
        ? manual.map((option) => (
            <label key={option.key} className="rent-index-option">
              <input
                type="checkbox"
                checked={chosen.includes(option.key)}
                onChange={(event) =>
                  onChoose(event.target.checked ? [...chosen, option.key] : chosen.filter((key) => key !== option.key))
                }
              />
              <span>{label(option)}</span>
            </label>
          ))
        : null}
      {assumed ? <p className="meta">{t(assumed)}</p> : null}
    </fieldset>
  );
}
