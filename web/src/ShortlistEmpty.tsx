import { t, type MessageKey } from "./i18n";
import { formatRoute } from "./route";
import { Button } from "./ui/Button";

const STEPS = {
  wide: [
    ["empty.step1", "empty.step1Note"],
    ["empty.step2", "empty.step2Note"],
    ["empty.step3", "empty.step3Note"],
  ],
  phone: [
    ["empty.phone1", "empty.phone1Note"],
    ["empty.phone2", "empty.phone2Note"],
    ["empty.phone3", "empty.phone3Note"],
  ],
} satisfies Record<string, [MessageKey, MessageKey][]>;

/** Nothing saved yet: how the first listing gets here, from the extension on a wide screen and the app on a phone. */
export function ShortlistEmpty({ wide, onAdd }: { wide: boolean; onAdd: () => void }) {
  return (
    <div className="sl-empty">
      {wide ? <h2 className="mark">{t("empty.title")}</h2> : null}
      <p className="lede">{t(wide ? "empty.lede" : "empty.phoneLede")}</p>
      <ol>
        {STEPS[wide ? "wide" : "phone"].map(([title, note], index) => (
          <li key={title} className="ui-card">
            <span className="sl-step" aria-hidden="true">{index + 1}</span>
            <span>
              <strong>{t(title)}</strong>
              <small>{t(note)}</small>
            </span>
          </li>
        ))}
      </ol>
      <div className="sl-empty-actions">
        {wide ? (
          <a className="ui-button ui-button-primary sl-empty-action" href={formatRoute({ screen: "settings", section: "phone-and-browser" })}>
            {t("empty.extension")}
          </a>
        ) : null}
        <Button variant="quiet" className="sl-add" onClick={onAdd}>{t("add.button")}</Button>
        <a className="ui-button ui-button-quiet sl-empty-action" href={formatRoute({ screen: "assumptions" })}>
          {t("empty.assumptions")}
        </a>
      </div>
    </div>
  );
}
