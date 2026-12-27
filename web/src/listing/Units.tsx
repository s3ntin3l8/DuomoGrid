import { useEffect, useRef, useState, type FormEvent } from "react";
import type { DeskListing, ListingPatch } from "../api";
import { eur, num, parseNumber, plain } from "../format";
import { t } from "../i18n";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { useAutoSave } from "../ui/useAutoSave";
import { stated } from "./parts";

type Unit = NonNullable<DeskListing["units"]>[number];
type Fields = Omit<Unit, "origin">;
type OnPatch = (body: ListingPatch) => Promise<unknown> | void;

// The server's limits (`src/domain/units.ts`).
const MAX_UNITS = 100;
const MAX_LABEL = 60;
const MAX_AMOUNT = 100_000;

const sameFields = (a: Fields, b: Fields) =>
  a.label === b.label && a.areaM2 === b.areaM2 && a.coldRentEur === b.coldRentEur && a.vacant === b.vacant;
const sameList = (a: Unit[], b: Unit[]) => a.length === b.length && a.every((unit, at) => sameFields(unit, b[at]));
const fields = ({ label, areaM2, coldRentEur, vacant }: Unit): Fields => ({ label, areaM2, coldRentEur, vacant });
const nameOf = (unit: Fields, at: number) => unit.label || t("units.numbered", { number: at + 1 });
const decimals = (value: number) => (Number.isInteger(value) ? 0 : 2);
const rentText = (unit: Fields) =>
  unit.vacant ? t("units.vacant") : unit.coldRentEur == null ? t("units.notStated") : eur(unit.coldRentEur, decimals(unit.coldRentEur));
const perM2Text = (unit: Fields) =>
  unit.vacant || unit.coldRentEur == null || unit.areaM2 == null ? "—" : eur(unit.coldRentEur / unit.areaM2, 2);

/** The open form: the unit it started from and its row, both null for a new one. */
type Editing = { original: Unit | null; at: number | null };

/** The row the form belongs to. Units can be identical, so the opened row counts first; after a reload moved it, its fields do. */
function rowOf(list: Unit[], editing: Editing | null): number {
  const original = editing?.original;
  if (!original) return -1;
  const opened = editing.at == null ? undefined : list[editing.at];
  return opened && sameFields(opened, original) ? editing.at! : list.findIndex((unit) => sameFields(unit, original));
}

/**
 * The units of a multi-family house for sale, with what the rent figure makes of them. Every change sends the whole
 * list. Nothing on the list row, which carries no units.
 */
export function Units({ row, onPatch }: { row: DeskListing; onPatch?: OnPatch }) {
  if (!row.units || (!onPatch && !row.units.length)) return null;
  return <UnitsBlock row={row} units={row.units} onPatch={onPatch} />;
}

function UnitsBlock({ row, units, onPatch }: { row: DeskListing; units: Unit[]; onPatch?: OnPatch }) {
  const [sending, setSending] = useState(0);
  const saver = useAutoSave<Unit[]>({
    value: units,
    isEqual: sameList,
    keepOnFailure: () => true,
    save: async (next) => {
      setSending((count) => count + 1);
      try {
        await onPatch?.({ units: next.map(fields) });
      } finally {
        setSending((count) => count - 1);
      }
    },
  });
  // The row is what the server holds. While a change is on its way, or did not arrive, the change is shown.
  const unsaved = saver.unsaved();
  const list = sending > 0 || unsaved ? saver.value : units;

  const [editing, setEditing] = useState<Editing | null>(null);
  const editedAt = rowOf(list, editing);
  // The row's button is a new element after the form, so the way back is kept as its place in the list.
  const openedAt = useRef<number | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const add = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  // The keyboard goes back to where the form was opened from, or to "Add" when that is gone.
  useEffect(() => {
    if (wasEditing.current && !editing) ((openedAt.current == null ? null : buttons.current[openedAt.current]) ?? add.current)?.focus();
    wasEditing.current = editing != null;
  }, [editing]);

  const open = (original: Unit | null, at: number | null) => {
    openedAt.current = at;
    setEditing({ original, at });
  };
  const submit = (next: Fields) => {
    const changed: Unit = { ...next, origin: "user" };
    // A unit saved as it was stays the seller's. One that has gone meanwhile is added again.
    if (editedAt < 0) saver.change([...list, changed]);
    else if (!sameFields(list[editedAt], next)) saver.change(list.map((unit, at) => (at === editedAt ? changed : unit)));
    setEditing(null);
  };
  const remove = () => {
    saver.change(list.filter((_, at) => at !== editedAt));
    openedAt.current = null;
    setEditing(null);
  };

  const fromText = list.length > 0 && list.every((unit) => unit.origin === "text");
  const missing = units.flatMap((unit, at) => (!unit.vacant && unit.coldRentEur == null ? [nameOf(unit, at)] : []));
  const form = editing ? (
    <UnitForm
      key={editing.original ? `${editing.at} ${JSON.stringify(fields(editing.original))}` : "new"}
      unit={editing.original}
      onSubmit={submit}
      onCancel={() => setEditing(null)}
      onRemove={editedAt < 0 ? undefined : remove}
    />
  ) : null;

  return (
    <section className="block calc-units" aria-busy={sending > 0}>
      <h3>{t("units.title")}</h3>
      {fromText ? <p className="note">{t("units.fromText")}</p> : null}
      {!list.length ? <p className="note">{t("units.none")}</p> : null}
      {list.length ? (
        <table>
          <thead>
            <tr>
              <th scope="col">{t("units.unit")}</th>
              <th scope="col">{t("units.size")}</th>
              <th scope="col">{t("units.coldRent")}</th>
              <th scope="col">{t("units.perM2")}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((unit, at) =>
              at === editedAt ? (
                <tr key={at}>
                  <td colSpan={4}>{form}</td>
                </tr>
              ) : (
                <tr key={at}>
                  <td>
                    {onPatch ? (
                      <button
                        type="button"
                        className="calc-unit-name"
                        aria-label={t("units.edit", { unit: nameOf(unit, at) })}
                        ref={(node) => {
                          buttons.current[at] = node;
                        }}
                        onClick={() => open(unit, at)}
                      >
                        {nameOf(unit, at)}
                      </button>
                    ) : (
                      nameOf(unit, at)
                    )}
                    {!fromText && unit.origin === "text" ? <span className="calc-unit-mark">{t("units.fromTextMark")}</span> : null}
                  </td>
                  <td>{unit.areaM2 == null ? t("units.notStated") : `${num(unit.areaM2, decimals(unit.areaM2))} m²`}</td>
                  <td>{rentText(unit)}</td>
                  <td>{perM2Text(unit)}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      ) : null}
      {row.coldRentSource === "listing" && missing.length ? (
        <p className="note">
          {t((stated(row).coldRentEur ?? 0) > 0 ? "units.missing" : "units.missingNone", { units: missing.join(", ") })}
        </p>
      ) : null}
      {unsaved && sending === 0 ? (
        <div className="row-actions">
          <p className="ui-field-error" role="status">
            {t("units.unsaved")}
          </p>
          <Button variant="quiet" onClick={saver.resend}>
            {t("units.saveAgain")}
          </Button>
          <Button variant="quiet" onClick={saver.discard}>
            {t("units.discard")}
          </Button>
        </div>
      ) : null}
      {editing && editedAt < 0 ? <div className="calc-unit-add">{form}</div> : null}
      {onPatch && !editing && list.length < MAX_UNITS ? (
        <button ref={add} type="button" className="ui-button ui-button-quiet calc-unit-add" onClick={() => open(null, null)}>
          {t("units.add")}
        </button>
      ) : null}
    </section>
  );
}

/** Null for an empty field, undefined for what the server would refuse. */
function readAmount(text: string): number | null | undefined {
  const value = parseNumber(text);
  return value == null || (value > 0 && value <= MAX_AMOUNT) ? value : undefined;
}

type FormProps = { unit: Unit | null; onSubmit: (next: Fields) => void; onCancel: () => void; onRemove?: () => void };

function UnitForm({ unit, onSubmit, onCancel, onRemove }: FormProps) {
  const [label, setLabel] = useState(unit?.label ?? "");
  const [size, setSize] = useState(unit?.areaM2 != null ? plain(unit.areaM2) : "");
  const [rent, setRent] = useState(unit?.coldRentEur != null ? plain(unit.coldRentEur) : "");
  const [vacant, setVacant] = useState(unit?.vacant ?? false);
  const [tried, setTried] = useState(false);
  const areaM2 = readAmount(size);
  const coldRentEur = vacant ? null : readAmount(rent);

  function send(event: FormEvent) {
    event.preventDefault();
    if (areaM2 === undefined || coldRentEur === undefined) return setTried(true);
    onSubmit({ label: label.trim(), areaM2, coldRentEur, vacant });
  }

  return (
    <form className="calc-unit-form" onSubmit={send} onKeyDown={(event) => event.key === "Escape" && onCancel()}>
      <Field label={t("units.name")} value={label} maxLength={MAX_LABEL} autoFocus onChange={(event) => setLabel(event.target.value)} />
      <Field
        label={t("units.sizeField")}
        inputMode="decimal"
        value={size}
        onChange={(event) => setSize(event.target.value)}
        error={tried && areaM2 === undefined ? t("units.invalid") : null}
      />
      <Field
        label={t("units.rentField")}
        inputMode="decimal"
        value={vacant ? "" : rent}
        disabled={vacant}
        onChange={(event) => setRent(event.target.value)}
        hint={t("units.rentHint")}
        error={tried && coldRentEur === undefined ? t("units.invalid") : null}
      />
      <label className="calc-unit-vacant">
        <input type="checkbox" checked={vacant} onChange={(event) => setVacant(event.target.checked)} />
        {t("units.vacantField")}
      </label>
      <div className="row-actions">
        <Button type="submit">{t("units.save")}</Button>
        <Button variant="quiet" onClick={onCancel}>
          {t("units.cancel")}
        </Button>
        {onRemove ? (
          <Button variant="danger" onClick={onRemove}>
            {t("units.remove")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
