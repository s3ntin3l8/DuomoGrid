import { useState } from "react";
import type { DeskListing } from "../api";
import { t } from "../i18n";
import { formatRoute } from "../route";
import { priceText } from "../ShortlistRow";
import { Button } from "../ui/Button";

export type DuplicateActions = {
  /** `id` becomes a linked listing of `of`, or one of its own again with `null`. */
  link: (id: string, of: string | null) => Promise<void>;
  dismiss: (id: string, other: string) => Promise<void>;
};

const PORTALS: Record<string, string> = { immobilienscout24: "ImmoScout24", immowelt: "Immowelt", baupilot: "baupilot" };

const portalOf = (row: DeskListing) => PORTALS[row.listing.source] ?? t("duplicate.byHand");

/** Where the other listing is, what it asks, and the ways to open it. */
function Other({ other }: { other: DeskListing }) {
  return (
    <p className="meta">
      <a href={formatRoute({ screen: "listing", id: other.id })}>{other.listing.title}</a>
      {" · "}
      {portalOf(other)} · {priceText(other)}
      {other.listing.sourceUrl ? (
        <>
          {" · "}
          <a href={other.listing.sourceUrl} target="_blank" rel="noreferrer">
            {t("detail.openListing")}
          </a>
        </>
      ) : null}
    </p>
  );
}

/**
 * The same home saved twice: what the server suggests, and what a person has linked. Nothing is linked without a press,
 * and the person chooses which listing is the main one.
 */
export function Duplicates({ row, others, actions }: { row: DeskListing; others: DeskListing[]; actions: DuplicateActions }) {
  /** The candidate whose main listing is being chosen. */
  const [choosing, setChoosing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const find = (id: string) => others.find((item) => item.id === id);
  const main = row.duplicateOf ? find(row.duplicateOf) : undefined;
  const linked = (row.duplicates ?? []).map(find).filter((item) => item != null);
  const candidates = (row.duplicateCandidates ?? []).flatMap((candidate) => {
    const other = find(candidate.id);
    // The rows may be newer than the detail: one linked since is no candidate any more.
    return other && !other.duplicateOf && !row.duplicateOf ? [{ other, reasons: candidate.reasons }] : [];
  });
  if (!main && !linked.length && !candidates.length) return null;

  async function run(write: () => Promise<void>) {
    setBusy(true);
    try {
      await write();
      setChoosing(null);
    } finally {
      setBusy(false);
    }
  }
  const press = (write: () => Promise<void>) => () => void run(write);

  return (
    <section className="lp-duplicates" aria-label={t("duplicate.section")}>
      {main ? (
        <div className="block">
          <h2>{t("duplicate.linkedTo")}</h2>
          <Other other={main} />
          <Button variant="quiet" disabled={busy} onClick={press(() => actions.link(row.id, null))}>
            {t("duplicate.undo")}
          </Button>
        </div>
      ) : null}
      {linked.map((other) => (
        <div className="block" key={other.id}>
          <h2>{t("duplicate.alsoOn", { portal: portalOf(other) })}</h2>
          <Other other={other} />
          <Button variant="quiet" disabled={busy} onClick={press(() => actions.link(other.id, null))}>
            {t("duplicate.undo")}
          </Button>
        </div>
      ))}
      {candidates.map(({ other, reasons }) => (
        <div className="block" key={other.id}>
          <h2>{t("duplicate.maybe", { title: other.listing.title })}</h2>
          <Other other={other} />
          {/* The server's words, in English like the flags. */}
          <p className="note">{reasons.join(", ")}</p>
          {choosing === other.id ? (
            <div role="group" aria-label={t("duplicate.which")}>
              <p>{t("duplicate.which")}</p>
              <Button disabled={busy} onClick={press(() => actions.link(other.id, row.id))}>
                {t("duplicate.keepThis", { portal: portalOf(row) })}
              </Button>
              <Button disabled={busy} onClick={press(() => actions.link(row.id, other.id))}>
                {t("duplicate.keepOther", { portal: portalOf(other) })}
              </Button>
              <Button variant="quiet" disabled={busy} onClick={() => setChoosing(null)}>
                {t("duplicate.cancel")}
              </Button>
            </div>
          ) : (
            <div>
              <Button disabled={busy} onClick={() => setChoosing(other.id)}>
                {t("duplicate.same")}
              </Button>
              <Button variant="quiet" disabled={busy} onClick={press(() => actions.dismiss(row.id, other.id))}>
                {t("duplicate.different")}
              </Button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
