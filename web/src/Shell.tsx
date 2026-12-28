import type { ReactNode } from "react";
import { t } from "./i18n";
import { formatRoute, type Screen } from "./route";
import "./shell.css";
import { Toaster } from "./ui/Toast";
import { useMedia } from "./useWide";

/** From here the bar shows the ask and settings entries as icons only, so they name themselves on hover. */
const TOP_BAR = "(min-width: 1200px)";

const ICONS = {
  shortlist: <path d="M4 6h16M4 12h16M4 18h16" />,
  map: <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" />,
  compare: <path d="M7 4v16M17 4v16M3 8h8M13 14h8" />,
  ask: <path d="M4 5h16v11H9l-5 4V5z" />,
  settings: (
    <>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </>
  ),
};

/** One list for all three widths; shell.css shows the entries of each. */
const ENTRIES = [
  { screen: "shortlist", label: "nav.shortlist" },
  { screen: "map", label: "nav.map" },
  { screen: "compare", label: "nav.compare" },
  { screen: "assumptions", label: "nav.assumptions" },
  { screen: "ask", label: "nav.ask", wide: "nav.askAssistant" },
  { screen: "settings", label: "nav.settings" },
] as const;

/** A screen with no entry of its own at some width marks the entry it is reached from. */
const WITHIN: Partial<Record<Screen, Screen>> = { map: "shortlist", assumptions: "settings" };

/** The frame of every screen: the navigation, the bars that belong to the whole desk, and the screen. */
export function Shell({
  screen,
  bars,
  asking,
  onAsk,
  children,
}: {
  screen: Screen;
  bars?: ReactNode;
  asking?: boolean;
  /** Takes a plain click on the ask entry, which otherwise follows its link to the full page. */
  onAsk?: (opener: HTMLElement) => void;
  children: ReactNode;
}) {
  const current = screen === "listing" || screen === "upcoming" ? "shortlist" : screen === "askHistory" ? "ask" : screen;
  const topBar = useMedia(TOP_BAR);
  return (
    <div className="frame" data-screen={screen} data-asking={asking || undefined}>
      <header className="desk-bar">
        <span className="desk-brand mark">
          <span className="desk-brand-full">{t("app.name")}</span>
          <span className="desk-brand-short" aria-hidden="true">{t("app.monogram")}</span>
        </span>
        <nav className="desk-nav" aria-label={t("nav.main")}>
          {ENTRIES.map((entry) => (
            <a
              key={entry.screen}
              className={`desk-link desk-link-${entry.screen}`}
              href={formatRoute({ screen: entry.screen })}
              title={
                topBar && (entry.screen === "ask" || entry.screen === "settings")
                  ? t("wide" in entry ? entry.wide : entry.label)
                  : undefined
              }
              aria-current={current === entry.screen ? "page" : undefined}
              data-within={WITHIN[current] === entry.screen ? current : undefined}
              onClick={
                entry.screen === "ask" && onAsk
                  ? (event) => {
                      // A modified click is the browser's, and opens the full page somewhere else.
                      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      onAsk(event.currentTarget);
                    }
                  : undefined
              }
            >
              {entry.screen === "assumptions" ? null : (
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  {ICONS[entry.screen]}
                </svg>
              )}
              {"wide" in entry ? (
                <>
                  <span className="desk-label-short">{t(entry.label)}</span>
                  <span className="desk-label-wide">{t(entry.wide)}</span>
                </>
              ) : (
                <span>{t(entry.label)}</span>
              )}
            </a>
          ))}
        </nav>
      </header>
      <div className="frame-body">
        {bars}
        {children}
      </div>
      <Toaster />
    </div>
  );
}
