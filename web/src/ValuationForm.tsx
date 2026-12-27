import { useId, useState, type FormEvent } from "react";
import type { ListingPatch, Valuation } from "./api";
import { area, num, parseNumber, plain, upTo } from "./format";
import { t } from "./i18n";
import { Button } from "./ui/Button";
import { Field } from "./ui/Field";
import { useSaveToast } from "./ui/Toast";
import {
  grossFloorArea,
  LEVEL_PARTS,
  modernisationPoints,
  POINT_PARTS,
  valuationPatch,
  weightedLevel,
  type EstimateDraft,
  type FormKey,
  type LevelPart,
  type NumberKey,
  type PointPart,
} from "./valuationModel";

type FormProps = {
  propertyType: string;
  yearBuilt: number | null;
  valuation: Valuation;
  draft: EstimateDraft;
  onDraft: (next: (current: EstimateDraft) => EstimateDraft) => void;
  onSave: (body: ListingPatch) => Promise<void>;
};

/** What a field shows: what is typed, else the owner's saved figure. A figure from elsewhere leaves it empty. */
function saved(valuation: Valuation, key: FormKey): string {
  const { origin, value } = valuation.inputs[key];
  if (origin !== "owner" || value == null) return "";
  return typeof value === "number" ? plain(value) : String(value);
}

export function ValuationForm({ propertyType, yearBuilt, valuation, draft, onDraft, onSave }: FormProps) {
  const [invalid, setInvalid] = useState<NumberKey[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useSaveToast();
  const house = propertyType === "house";

  const value = (key: FormKey) => draft[key] ?? saved(valuation, key);
  const set = (key: FormKey, text: string) => onDraft((current) => ({ ...current, [key]: text }));

  function send(sent: EstimateDraft, body: ListingPatch) {
    setBusy(true);
    setError("");
    void onSave(body)
      .then(() => {
        // What was typed while the save ran stays.
        onDraft((current) => Object.fromEntries(Object.entries(current).filter(([key, text]) => sent[key as FormKey] !== text)));
        toast.done({ key: "toast.saved" });
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : t("correct.failed"));
        toast.failed({ retry: () => send(sent, body) });
      })
      .finally(() => setBusy(false));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    // Points typed before the year was corrected have no field now, so they are not sent.
    const { modernisationPoints: typedPoints, ...rest } = draft;
    const sent = valuation.modernisationPointsNeeded || typedPoints === undefined ? draft : rest;
    const read = valuationPatch(sent);
    setInvalid(read.invalid);
    if (read.invalid.length) return;
    if (Object.keys(read.patch).length) send(sent, { valuation: read.patch });
  }

  function number(key: NumberKey) {
    const resolved = valuation.inputs[key];
    const other = resolved.origin && resolved.origin !== "owner" && typeof resolved.value === "number" ? resolved.value : null;
    const hint = [
      t(`estimate.hint.${key}`),
      other != null ? t("estimate.hint.usedWhileEmpty", { value: upTo(other, 3) }) : "",
    ]
      .filter(Boolean)
      .join(" ");
    return (
      <Field
        name={`valuation.${key}`}
        label={t(`estimate.field.${key}`)}
        hint={hint || undefined}
        error={invalid.includes(key) ? t(key === "ownershipShare" ? "estimate.invalidShare" : "estimate.invalid") : undefined}
        inputMode={key === "ownershipShare" ? "text" : "decimal"}
        value={value(key)}
        onChange={(event) => set(key, event.target.value)}
      />
    );
  }

  function choice(key: "kind" | "storeys" | "cellar" | "attic", options: [string, string][]) {
    return (
      <Select name={`valuation.${key}`} label={t(`estimate.field.${key}`)} value={value(key)} onChange={(text) => set(key, text)}>
        <option value="">{t("correct.unknown")}</option>
        {options.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </Select>
    );
  }

  return (
    <form noValidate onSubmit={submit}>
      {/* The income value needs the land too, so every kind of home has these. */}
      <fieldset>
        <legend>{t("estimate.group.land")}</legend>
        {number("landEurPerM2")}
        {number("ownershipShare")}
      </fieldset>
      <fieldset>
        <legend>{t("estimate.group.building")}</legend>
        {house ? (
          <>
            {number("grossFloorAreaM2")}
            <FloorAreaHelper onUse={(sum) => set("grossFloorAreaM2", plain(sum))} />
            {choice("kind", (["detached", "end", "middle"] as const).map((id) => [id, t(`estimate.kind.${id}`)]))}
            {choice("storeys", (["1", "2"] as const).map((id) => [id, t(`estimate.storeys.${id}`)]))}
            {choice("cellar", [["true", t("estimate.cellar.yes")], ["false", t("estimate.cellar.no")]])}
            {choice("attic", (["converted", "unconverted", "flat"] as const).map((id) => [id, t(`estimate.attic.${id}`)]))}
            {number("standardLevel")}
            <LevelHelper onUse={(level) => set("standardLevel", plain(level))} />
          </>
        ) : null}
        {valuation.modernisationPointsNeeded ? (
          <>
            {number("modernisationPoints")}
            <PointsHelper onUse={(points) => set("modernisationPoints", String(points))} />
          </>
        ) : (
          <p className="meta">{t("estimate.points.notNeeded", { year: String(yearBuilt) })}</p>
        )}
        {house ? number("outdoorWorksEur") : null}
      </fieldset>
      <fieldset>
        <legend>{t("estimate.group.market")}</legend>
        {house ? number("costMarketFactor") : null}
        {number("yieldPercent")}
        {number("rentEurPerM2")}
        {number("parkingRentEur")}
        {propertyType === "multi" ? number("homes") : null}
        {number("comparableEurPerM2")}
        <Field
          name="valuation.sourceNote"
          label={t("estimate.field.sourceNote")}
          hint={t("estimate.hint.sourceNote")}
          maxLength={200}
          value={value("sourceNote")}
          onChange={(event) => set("sourceNote", event.target.value)}
        />
      </fieldset>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="row-actions">
        <Button type="submit" disabled={busy} aria-busy={busy || undefined}>
          {t("estimate.save")}
        </Button>
      </div>
    </form>
  );
}

function Select({
  label,
  value,
  onChange,
  name,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  name?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="ui-field">
      <label className="ui-field-label" htmlFor={id}>
        {label}
      </label>
      <select id={id} name={name} className="ui-field-input" value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </div>
  );
}

/** Outer length times outer width, a level at a time. Only the sum goes into the form. */
function FloorAreaHelper({ onUse }: { onUse: (sum: number) => void }) {
  const [levels, setLevels] = useState([{ id: 0, length: "", width: "" }]);
  const sum = grossFloorArea(levels.map((level) => ({ length: parseNumber(level.length) ?? null, width: parseNumber(level.width) ?? null })));
  const change = (id: number, key: "length" | "width", text: string) =>
    setLevels((current) => current.map((level) => (level.id === id ? { ...level, [key]: text } : level)));
  return (
    <details className="estimate-helper">
      <summary>{t("estimate.area.title")}</summary>
      <p className="meta">{t("estimate.area.intro")}</p>
      {levels.map((level, index) => (
        <div className="estimate-level" key={level.id}>
          <Field
            label={t("estimate.area.length", { level: index + 1 })}
            inputMode="decimal"
            value={level.length}
            onChange={(event) => change(level.id, "length", event.target.value)}
          />
          <Field
            label={t("estimate.area.width", { level: index + 1 })}
            inputMode="decimal"
            value={level.width}
            onChange={(event) => change(level.id, "width", event.target.value)}
          />
          {levels.length > 1 ? (
            <Button
              variant="quiet"
              aria-label={t("estimate.area.remove", { level: index + 1 })}
              onClick={() => setLevels((current) => current.filter((item) => item.id !== level.id))}
            >
              ×
            </Button>
          ) : null}
        </div>
      ))}
      <div className="row-actions">
        <Button variant="quiet" onClick={() => setLevels((current) => [...current, { id: current[current.length - 1].id + 1, length: "", width: "" }])}>
          {t("estimate.area.add")}
        </Button>
        <Button variant="quiet" disabled={sum == null} onClick={() => onUse(sum!)}>
          {sum == null ? t("estimate.area.incomplete") : t("estimate.use", { value: area(sum) })}
        </Button>
      </div>
    </details>
  );
}

function LevelHelper({ onUse }: { onUse: (level: number) => void }) {
  const [chosen, setChosen] = useState<Partial<Record<LevelPart, number>>>({});
  const level = weightedLevel(chosen);
  return (
    <details className="estimate-helper">
      <summary>{t("estimate.level.title")}</summary>
      <p className="meta">{t("estimate.level.intro")}</p>
      {LEVEL_PARTS.map(({ key, weight }) => (
        <Select
          key={key}
          label={t("estimate.level.weighted", { part: t(`estimate.level.part.${key}`), weight })}
          value={String(chosen[key] ?? "")}
          onChange={(text) => setChosen((current) => ({ ...current, [key]: text ? Number(text) : undefined }))}
        >
          <option value="">{t("correct.unknown")}</option>
          {[1, 2, 3, 4, 5].map((step) => (
            <option key={step} value={step}>
              {step}
            </option>
          ))}
        </Select>
      ))}
      <div className="row-actions">
        <Button variant="quiet" disabled={level == null} onClick={() => onUse(level!)}>
          {level == null ? t("estimate.level.incomplete") : t("estimate.use", { value: upTo(level, 2) })}
        </Button>
      </div>
    </details>
  );
}

function PointsHelper({ onUse }: { onUse: (points: number) => void }) {
  const [chosen, setChosen] = useState<Partial<Record<PointPart, number>>>({});
  const points = modernisationPoints(chosen);
  return (
    <details className="estimate-helper">
      <summary>{t("estimate.points.title")}</summary>
      <p className="meta">{t("estimate.points.intro")}</p>
      {POINT_PARTS.map(({ key, max }) => (
        <Select
          key={key}
          label={t("estimate.points.upTo", { part: t(`estimate.points.part.${key}`), max })}
          value={String(chosen[key] ?? 0)}
          onChange={(text) => setChosen((current) => ({ ...current, [key]: Number(text) }))}
        >
          {Array.from({ length: max + 1 }, (_, step) => (
            <option key={step} value={step}>
              {step}
            </option>
          ))}
        </Select>
      ))}
      <div className="row-actions">
        <Button variant="quiet" onClick={() => onUse(points)}>
          {t("estimate.use", { value: num(points) })}
        </Button>
      </div>
    </details>
  );
}
