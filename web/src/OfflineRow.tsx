import type { Ref } from "react";
import type { DeskListing } from "./api";
import { eur, monthDay } from "./format";
import { t } from "./i18n";
import { formatRoute } from "./route";
import { facts, priceText } from "./ShortlistRow";
import { StoredImage } from "./StoredImage";

/** A listing that has left the portal: the saved copy, its last asking price and the way to pass it. */
export function OfflineRow({
  row,
  selected,
  picked,
  onPick,
  onChoose,
  onPass,
  ref,
}: {
  row: DeskListing;
  selected: boolean;
  picked: boolean;
  onPick: () => void;
  onChoose: (how: "press" | "focus") => void;
  onPass: () => void;
  ref?: Ref<HTMLLIElement>;
}) {
  const { offer, priceEur, title } = row.listing;
  const price =
    priceEur == null ? null : t("offline.lastPrice", { price: offer === "rent" ? t("row.cold", { amount: eur(priceEur) }) : priceText(row) });
  return (
    <li
      ref={ref}
      className={selected ? "sl-row sl-gone on" : "sl-row sl-gone"}
      onClick={(event) => {
        if (!(event.target as Element).closest("a, label, button")) onChoose("press");
      }}
    >
      {/* No box to start a comparison here, but a pick made earlier can still be taken back. */}
      {picked ? (
        <label className="sl-pick">
          <input type="checkbox" aria-label={t("app.compareListing", { title })} checked onChange={onPick} />
        </label>
      ) : (
        <span className="sl-pick" />
      )}
      {row.coverUrl ? <StoredImage className="sl-thumb" copyPath={row.coverCopyPath} url={row.coverUrl} alt="" retry="mark" /> : <span className="sl-thumb" />}
      <span className="sl-text">
        <span className="sl-gone-head">
          <a className="sl-title" href={formatRoute({ screen: "listing", id: row.id })} onFocus={() => onChoose("focus")}>
            {title}
          </a>
          {row.offlineSince ? <span className="ui-tag ui-tag-neutral">{t("offline.tag", { date: monthDay(row.offlineSince) })}</span> : null}
        </span>
        <small>{[facts(row, false), price].filter(Boolean).join(" · ")}</small>
        <small>{t("offline.kept")}</small>
        <button className="sl-gone-pass" type="button" onClick={onPass}>
          {t("offline.toPassed")}
        </button>
      </span>
    </li>
  );
}
