/** The clock button that opens the earlier conversations, on the assistant's page and in its panel. */
import { t } from "./i18n";
import { formatRoute } from "./route";
import "./ask.css";

export function HistoryLink() {
  return (
    <a className="history-link" href={formatRoute({ screen: "askHistory" })} aria-label={t("conversations.button")} title={t("conversations.button")}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
    </a>
  );
}
