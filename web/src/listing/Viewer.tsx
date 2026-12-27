import { useEffect, useRef, useState, type KeyboardEvent, type RefObject, type TouchEvent } from "react";
import type { DeskListing } from "../api";
import { t } from "../i18n";
import { StoredImage } from "../StoredImage";
import { CrossFade } from "../ui/CrossFade";
import { Dialog } from "../ui/Dialog";
import { Tabs } from "../ui/Tabs";
import "./viewer.css";

type Image = DeskListing["listing"]["images"][number];
type Kind = Image["kind"];

export type ViewerStart = { kind: Kind; index: number };

/** How far a finger travels sideways before it counts as a swipe. */
const SWIPE_PX = 50;

/** The portal's photos and floor plans, full screen. */
export function Viewer({
  open = true,
  title,
  images,
  start,
  onClose,
  returnFocus,
}: {
  /** False while it leaves. */
  open?: boolean;
  title: string;
  images: Image[];
  start: ViewerStart;
  onClose: () => void;
  /** The control that opened the viewer; empty after a link. */
  returnFocus: RefObject<HTMLElement | null>;
}) {
  const [chosen, setChosen] = useState<Kind>(start.kind);
  const [at, setAt] = useState<Record<Kind, number>>({ photo: 0, floorplan: 0, [start.kind]: start.index });
  const stage = useRef<HTMLDivElement>(null);
  const touched = useRef<{ x: number; y: number } | null>(null);
  const current = useRef<HTMLButtonElement>(null);
  /** The pictures that were current or next to it. Only these have a thumbnail, so opening loads three, not all. */
  const seen = useRef(new Set<string>());

  const lists: Record<Kind, Image[]> = {
    photo: images.filter((image) => image.kind === "photo"),
    floorplan: images.filter((image) => image.kind === "floorplan"),
  };
  const kind: Kind = lists[chosen].length ? chosen : chosen === "photo" ? "floorplan" : "photo";
  const list = lists[kind];
  const index = Math.max(0, Math.min(at[kind], list.length - 1));
  const near = [index - 1, index, index + 1].filter((item) => item >= 0 && item < list.length);
  near.forEach((item) => seen.current.add(list[item].url));

  useEffect(() => {
    current.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [kind, index]);

  const go = (to: number) => setAt((held) => ({ ...held, [kind]: Math.max(0, Math.min(to, list.length - 1)) }));

  function onKeyDown(event: KeyboardEvent) {
    // On a tab the arrows move between the tabs.
    if ((event.target as Element).getAttribute("role") === "tab") return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    go(index + (event.key === "ArrowLeft" ? -1 : 1));
  }

  function onTouchStart(event: TouchEvent) {
    // A second finger is a pinch, not a swipe.
    touched.current = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
  }

  function onTouchEnd(event: TouchEvent) {
    const from = touched.current;
    touched.current = null;
    if (!from) return;
    const x = event.changedTouches[0].clientX - from.x;
    const y = event.changedTouches[0].clientY - from.y;
    if (Math.abs(x) < SWIPE_PX || Math.abs(x) < Math.abs(y)) return;
    go(index + (x < 0 ? 1 : -1));
  }

  const image = list[index];
  if (!image) return null;
  const tabs = (["photo", "floorplan"] as const)
    .filter((item) => lists[item].length)
    .map((item) => ({ id: item, label: t(item === "photo" ? "viewer.photos" : "viewer.plans", { count: lists[item].length }) }));

  return (
    <Dialog full open={open} address="photo" onOpenChange={onClose} title={title} initialFocus={stage} returnFocus={returnFocus} onKeyDown={onKeyDown}>
      <Tabs
        className="viewer"
        label={t("viewer.tabs")}
        tabs={tabs}
        value={kind}
        onValueChange={(next) => setChosen(next as Kind)}
        aside={
          <>
            <span className="viewer-position" aria-live="polite">
              {t("gallery.position", { number: index + 1, total: list.length })}
            </span>
            <button type="button" className="viewer-button" aria-label={t("gallery.close")} onClick={onClose}>
              ×
            </button>
          </>
        }
        panel={
          <CrossFade on={kind} className="viewer-content">
            <div className="viewer-row">
              {/* `aria-disabled`, not `disabled`: a disabled button drops the focus, and with it the arrow keys. */}
              <button type="button" className="viewer-button viewer-step" aria-label={t("gallery.previous")} aria-disabled={index === 0} onClick={() => go(index - 1)}>
                ‹
              </button>
              <div className="viewer-stage" ref={stage} tabIndex={-1} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
                {near.map((item) => (
                  <div key={list[item].url} className="viewer-slide" data-current={item === index} aria-hidden={item !== index}>
                    <StoredImage copyPath={list[item].copyPath} url={list[item].url} alt={list[item].caption ?? ""} goneText={t("gallery.gone")} retry />
                  </div>
                ))}
              </div>
              <button type="button" className="viewer-button viewer-step" aria-label={t("gallery.next")} aria-disabled={index === list.length - 1} onClick={() => go(index + 1)}>
                ›
              </button>
            </div>
            <p className="viewer-caption">
              {image.caption}
              {image.url ? (
                <a href={image.url} target="_blank" rel="noreferrer noopener">
                  {t("gallery.original")}
                </a>
              ) : null}
            </p>
            <ul className="viewer-strip">
              {list.map((item, position) => (
                <li key={item.url}>
                  <button
                    type="button"
                    ref={position === index ? current : undefined}
                    className="viewer-thumb"
                    aria-label={item.caption ?? t("gallery.imageNumber", { number: position + 1 })}
                    aria-current={position === index}
                    onClick={() => go(position)}
                  >
                    {seen.current.has(item.url) ? <StoredImage copyPath={item.copyPath} url={item.url} alt="" /> : position + 1}
                  </button>
                </li>
              ))}
            </ul>
          </CrossFade>
        }
      />
    </Dialog>
  );
}
