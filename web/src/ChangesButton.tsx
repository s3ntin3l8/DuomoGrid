import { useCallback, useEffect, useState } from "react";
import type { DeskListing } from "./api";
import { changesSince, readLastVisit, seenNow, writeLastVisit, type Change, type LastVisit, type Model } from "./changes";
import { eur, num } from "./format";
import { loadLanguage, plural, t } from "./i18n";
import { formatRoute } from "./route";
import { Button } from "./ui/Button";
import { Popover } from "./ui/Popover";

function dayText(iso: string): string {
  return new Intl.DateTimeFormat(loadLanguage() === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "long" }).format(new Date(iso));
}

function figure(change: Change & { kind: "market" }, value: number): string {
  return change.key === "interest" ? `${num(value, 2)} %` : `${eur(value, 3)}/kWh`;
}

/** The headline of an entry and the line under it. */
function words(change: Change): [string, string] {
  if (change.kind === "market") {
    return [
      t(`changes.market.${change.key}`, { value: figure(change, change.value) }),
      t("changes.youUse", { value: figure(change, change.inUse) }),
    ];
  }
  const price = change.priceEur == null ? t("row.priceNotStated") : eur(change.priceEur);
  if (change.kind === "saved") return [t("changes.saved"), `${change.title} · ${price}`];
  return [
    t(change.kind === "drop" ? "changes.priceDown" : "changes.priceUp", { amount: eur(change.amountEur) }),
    `${change.title} · ${t("changes.now", { price })}`,
  ];
}

export type LastVisitState = { since: LastVisit | null; onSeen: (next: LastVisit) => void };

/**
 * The mark the count starts from. It belongs to the whole desk, so a first visit sets it on whichever screen it opens.
 * After that only "Mark all as seen" moves it.
 */
export function useLastVisit(model: Model | null, ready: boolean): LastVisitState {
  const [since, setSince] = useState(readLastVisit);
  const onSeen = useCallback((next: LastVisit) => {
    writeLastVisit(next);
    setSince(next);
  }, []);
  useEffect(() => {
    if (!since && ready) onSeen(seenNow(model, null, new Date()));
  }, [since, ready, model, onSeen]);
  return { since, onSeen };
}

/** "n changes" in the shortlist's bar, and the panel behind it. Nothing when nothing changed. */
export function Changes({ rows, model, since, onSeen }: { rows: DeskListing[]; model: Model | null } & LastVisitState) {
  const [open, setOpen] = useState(false);

  const changes = changesSince(rows, model, since);
  if (!since || changes.length === 0) return null;

  function markSeen() {
    // The button that opened the panel is about to go, so the keyboard goes to the status tabs.
    document.querySelector<HTMLElement>('.sl-tabs [role="tab"][aria-selected="true"]')?.focus();
    onSeen(seenNow(model, since, new Date()));
    setOpen(false);
  }

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label={t("changes.title")}
      trigger={<Button variant="quiet" className="sl-changes">{plural(changes.length, "changes.count.one", "changes.count.other")}</Button>}
    >
      <div className="changes">
        <div className="changes-head">
          <h2>{t("changes.title")}</h2>
          <span>{dayText(since.at)}</span>
        </div>
        <ul>
          {changes.map((change) => {
            const [head, detail] = words(change);
            const key = change.kind === "market" ? change.key : `${change.id}-${change.kind}-${change.at}`;
            const to = change.kind === "market" ? formatRoute({ screen: "assumptions" }) : formatRoute({ screen: "listing", id: change.id });
            return (
              <li key={key}>
                <a href={to} onClick={() => setOpen(false)}>
                  <span aria-hidden="true" className={`changes-mark ${change.kind}`} />
                  <span>
                    <strong>{head}</strong>
                    <small>{detail}</small>
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
        <Button variant="quiet" onClick={markSeen}>{t("changes.markSeen")}</Button>
      </div>
    </Popover>
  );
}
