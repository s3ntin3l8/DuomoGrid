import type { CSSProperties } from "react";
import { scoreBand } from "../format";
import { t } from "../i18n";
import { cx } from "./cx";
import { shownVerdict } from "../analysisText";

/**
 * A score with its verdict words. Without a score (a rental, a plot) there is no number.
 * The colour follows the verdict band and is never the only cue.
 */
export function ScoreRing({
  score,
  verdict,
  notScoredLabel = t("ui.notScored"),
  className,
}: {
  score?: number | null;
  verdict?: string;
  notScoredLabel?: string;
  className?: string;
}) {
  if (score == null) {
    return (
      <div className={cx("ui-score", "ui-score-none", className)}>
        <span className="ui-score-ring" aria-hidden="true" />
        <span className="ui-score-verdict">{notScoredLabel}</span>
      </div>
    );
  }
  const band = verdict ? scoreBand(verdict) : null;
  return (
    <div className={cx("ui-score", band && `ui-score-${band.replaceAll(" ", "-")}`, className)}>
      <span className="ui-score-ring" style={{ "--score": score } as CSSProperties}>
        <span className="ui-score-number">{score}</span>
      </span>
      {verdict ? <span className="ui-score-verdict">{shownVerdict(verdict)}</span> : null}
    </div>
  );
}
