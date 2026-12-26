import { useContext, useId } from "react";
import type { DeskListing, ReactionValue } from "../api";
import { t } from "../i18n";
import { DeskHousehold } from "../opinions";
import { Chip } from "../ui/Chip";
import "./opinions.css";

const VALUES: ReactionValue[] = ["like", "unsure", "no"];

/** The rating of whoever uses this device, and what everyone of the household thinks. */
export function Rating({ row }: { row: DeskListing }) {
  const household = useContext(DeskHousehold);
  const label = useId();
  if (!household) return null;
  const { people, me, ask, rate } = household;
  const of = (personId: string | null) => (row.reactions ?? []).find((item) => item.personId === personId)?.value ?? null;
  const mine = of(me);
  return (
    <div className="lp-rating">
      <span className="lp-choice-label" id={label}>
        {t("rating.yours")}
      </span>
      <div className="lp-rate" role="group" aria-labelledby={label}>
        {VALUES.map((value) => (
          <Chip key={value} pressed={mine === value} onPressedChange={(pressed) => (me === null ? ask() : rate(row, pressed ? value : null))}>
            {t(`rating.${value}`)}
          </Chip>
        ))}
      </div>
      {people.length > 0 ? (
        <ul className="lp-views" aria-label={t("rating.everyone")}>
          {people.map((person) => (
            <li key={person.id}>
              <span className="lp-view-name">{person.name}: </span>
              <span>{t(`rating.state.${of(person.id) ?? "none"}`)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
