import { useContext, useState, type ReactNode } from "react";
import type { DeskListing } from "./api";
import {
  activeCount,
  BOUNDS,
  clearFilters,
  placeSort,
  PROPERTY_TYPES,
  shownSort,
  shownView,
  SORTS,
  townKey,
  townsOf,
  unknownCount,
  viewPossible,
  VIEWS,
  type BoundKey,
  type ListFilters,
  type Sort,
  type View,
  type Voters,
} from "./filters";
import { parseNumber, plain, propertyLabel } from "./format";
import { plural, t } from "./i18n";
import { DeskPlaces } from "./places";
import { Button } from "./ui/Button";
import { Chip } from "./ui/Chip";
import { Field } from "./ui/Field";
import { Popover } from "./ui/Popover";
import { useBackToClose } from "./ui/backToClose";

/** The search field, always there, and the button that opens the rest of the filters and the order. */
export function FilterBar({
  rows,
  filters,
  voters,
  onChange,
  children,
}: {
  /** Every saved listing, for the towns to choose from and the count left out. */
  rows: DeskListing[];
  filters: ListFilters;
  voters: Voters | null;
  onChange: (next: ListFilters) => void;
  /** Stands beside the Filters button. */
  children?: ReactNode;
}) {
  const count = activeCount(filters, voters);
  const [open, setOpen] = useState(false);
  useBackToClose(open, () => setOpen(false));
  return (
    <div className="sl-find" role="search">
      <input
        type="search"
        className="ui-field-input sl-search"
        aria-label={t("filters.search")}
        placeholder={t("filters.search")}
        value={filters.search}
        onChange={(event) => onChange({ ...filters, search: event.target.value })}
      />
      <Popover
        label={t("filters.panel")}
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button variant="quiet" className="sl-filters">
            {count > 0 ? t("filters.buttonCount", { count }) : t("filters.button")}
          </Button>
        }
      >
        <Panel rows={rows} filters={filters} voters={voters} onChange={onChange} />
      </Popover>
      {children}
    </div>
  );
}

function toggled<T>(list: T[], item: T, same: (other: T) => boolean): T[] {
  return list.some(same) ? list.filter((other) => !same(other)) : [...list, item];
}

function Panel({
  rows,
  filters,
  voters,
  onChange,
}: {
  rows: DeskListing[];
  filters: ListFilters;
  voters: Voters | null;
  onChange: (next: ListFilters) => void;
}) {
  // A new number empties the fields, also of text that never became a bound.
  const [cleared, setCleared] = useState(0);
  const places = useContext(DeskPlaces);
  const towns = townsOf(rows, filters.towns);
  const unknown = unknownCount(rows, filters, voters);
  const everyone = (voters?.people.length ?? 0) > 2;
  return (
    <div className="filters">
      <label className="ui-field">
        <span className="ui-field-label">{t("filters.view")}</span>
        <select
          className="ui-field-input"
          name="view"
          aria-describedby={voters?.me ? undefined : "filters-view-hint"}
          value={shownView(filters.view, voters)}
          onChange={(event) => onChange({ ...filters, view: event.target.value as View })}
        >
          {VIEWS.map((id) => (
            <option key={id} value={id} disabled={!viewPossible(id, voters)}>
              {t(id === "bothLike" && everyone ? "view.everyoneLikes" : `view.${id}`)}
            </option>
          ))}
        </select>
      </label>
      {voters?.me ? null : <p className="ui-field-hint" id="filters-view-hint">{t("filters.viewNeedsPerson")}</p>}
      <label className="ui-field">
        <span className="ui-field-label">{t("filters.sort")}</span>
        <select className="ui-field-input" name="sort" value={shownSort(filters.sort, places)} onChange={(event) => onChange({ ...filters, sort: event.target.value as Sort })}>
          {SORTS.map((id) => (
            <option key={id} value={id}>{t(`sort.${id}`)}</option>
          ))}
          {places.map((place) => (
            <option key={place.id} value={placeSort(place.id)}>{t("sort.place", { place: place.name })}</option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend>{t("filters.types")}</legend>
        <div className="filters-chips">
          {PROPERTY_TYPES.map((type) => (
            <Chip
              key={type}
              pressed={filters.types.includes(type)}
              onPressedChange={() => onChange({ ...filters, types: toggled(filters.types, type, (other) => other === type) })}
            >
              {propertyLabel(type)}
            </Chip>
          ))}
        </div>
      </fieldset>
      {towns.length > 0 ? (
        <fieldset>
          <legend>{t("filters.towns")}</legend>
          <div className="filters-chips">
            {towns.map((town) => {
              const same = (other: string) => townKey(other) === townKey(town);
              return (
                <Chip key={town} pressed={filters.towns.some(same)} onPressedChange={() => onChange({ ...filters, towns: toggled(filters.towns, town, same) })}>
                  {town}
                </Chip>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      {BOUNDS.map((key) => (
        <Bounds key={`${key}-${cleared}`} name={key} filters={filters} onChange={onChange} />
      ))}
      {unknown > 0 ? (
        <p className="meta" role="status">{plural(unknown, "filters.unknown.one", "filters.unknown.other")}</p>
      ) : null}
      {activeCount(filters, voters) > 0 ? (
        <Button
          variant="quiet"
          onClick={() => {
            setCleared(cleared + 1);
            onChange(clearFilters(filters));
          }}
        >
          {t("filters.clear")}
        </Button>
      ) : null}
    </div>
  );
}

function Bounds({ name, filters, onChange }: { name: BoundKey; filters: ListFilters; onChange: (next: ListFilters) => void }) {
  const off = name === "price" && filters.offer === "all";
  const set = (end: "min" | "max", value: number | null) => onChange({ ...filters, [name]: { ...filters[name], [end]: value } });
  return (
    <fieldset>
      <legend>{t(`filters.${name}`)}</legend>
      <div className="filters-range">
        {(["min", "max"] as const).map((end) => (
          <BoundField
            key={end}
            name={`${name}-${end}`}
            label={t(`filters.${end}`)}
            value={filters[name][end]}
            disabled={off}
            onChange={(value) => set(end, value)}
          />
        ))}
      </div>
      {off ? <p className="ui-field-hint">{t("filters.priceNeedsOffer")}</p> : null}
    </fieldset>
  );
}

/** Holds what is typed, so `2,` stays while the bound is 2. */
function BoundField({
  name,
  label,
  value,
  disabled,
  onChange,
}: {
  name: string;
  label: string;
  value: number | null;
  disabled: boolean;
  onChange: (value: number | null) => void;
}) {
  const [draft, setDraft] = useState(() => (value == null ? "" : plain(value)));
  const parsed = parseNumber(draft);
  // A bound changed from outside wins over what was typed.
  const shown = (parsed ?? null) === value ? draft : value == null ? "" : plain(value);
  const invalid = !disabled && shown !== "" && (parseNumber(shown) === undefined || (parseNumber(shown) ?? 0) < 0);
  return (
    <Field
      name={name}
      label={label}
      inputMode="decimal"
      disabled={disabled}
      value={disabled ? "" : shown}
      error={invalid ? t("filters.notANumber") : undefined}
      onChange={(event) => {
        setDraft(event.target.value);
        const next = parseNumber(event.target.value);
        onChange(next != null && next >= 0 ? next : null);
      }}
    />
  );
}
