import type { Assumptions, StateOption } from "../api";
import { plain, withPercent } from "../format";
import { t } from "../i18n";
import type { Draft } from "./draft";

export function whereSummary(draft: Assumptions, states: StateOption[]): string {
  return states.find((item) => item.id === draft.defaultState)?.name ?? t("settings.none");
}

export function Where({ draft, set, states }: Draft & { states: StateOption[] }) {
  return (
    <div className="fields">
      <label>
        {t("settings.defaultState")}
        <select value={draft.defaultState ?? ""} onChange={(event) => set("defaultState", event.target.value || null)}>
          <option value="">{t("settings.none")}</option>
          {states.map((state) => (
            <option key={state.id} value={state.id}>
              {state.name} · {withPercent(plain(state.tax))}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
