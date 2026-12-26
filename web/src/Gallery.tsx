import { useEffect, useState } from "react";
import type { DeskListing } from "./api";
import { plural, t } from "./i18n";
import { Viewer, type ViewerStart } from "./listing/Viewer";
import { StoredImage } from "./StoredImage";
import { Failed } from "./ui/LoadState";

type Image = DeskListing["listing"]["images"][number];
/** What the viewer needs of a picture. One of the household's own has no portal address. */
export type Viewed = Pick<Image, "url" | "copyPath" | "caption">;

function Picture({ image, onGone }: { image: Viewed; onGone?: (retry: () => void) => void }) {
  return <StoredImage copyPath={image.copyPath} url={image.url} alt={image.caption ?? ""} goneText={t("gallery.gone")} onGone={onGone} />;
}

function fromPortal(images: Viewed[]): boolean {
  return images.some((image) => !image.copyPath);
}

/** The household's own photos. The portal's pictures open in `listing/Viewer.tsx`. */
export function Lightbox({ open, onClose, onStep }: { open: { list: Viewed[]; index: number }; onClose: () => void; onStep: (by: number) => void }) {
  const image = open.list[open.index];
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") onStep(-1);
      if (event.key === "ArrowRight") onStep(1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onStep]);
  if (!image) return null;
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={image.caption ?? t("gallery.image")} onClick={onClose}>
      <figure onClick={(event) => event.stopPropagation()}>
        <Picture image={image} />
        <figcaption>
          {image.caption ? `${image.caption} · ` : ""}
          {t("gallery.position", { number: open.index + 1, total: open.list.length })}
        </figcaption>
        <div className="row-actions">
          <button className="quiet" type="button" onClick={() => onStep(-1)} disabled={open.list.length < 2}>
            {t("gallery.previous")}
          </button>
          <button className="quiet" type="button" onClick={() => onStep(1)} disabled={open.list.length < 2}>
            {t("gallery.next")}
          </button>
          {image.url ? (
            <a href={image.url} target="_blank" rel="noreferrer noopener">
              {t("gallery.original")}
            </a>
          ) : null}
          <button className="primary" type="button" onClick={onClose}>
            {t("gallery.close")}
          </button>
        </div>
      </figure>
    </div>
  );
}

/** The cover with the number of pictures, or the floor plans as their own block. Both open the full-screen viewer. */
export function Gallery({ row, part }: { row: DeskListing; part: "cover" | "floorplans" }) {
  const [open, setOpen] = useState<ViewerStart | null>(null);
  /** How to load again each picture that neither address gave. */
  const [gone, setGone] = useState(new Map<string, () => void>());
  const lost = (url: string) => (retry: () => void) => setGone((held) => new Map(held).set(url, retry));
  const again = () => {
    gone.forEach((retry) => retry());
    setGone(new Map());
  };
  const failed = gone.size > 0 ? <Failed compact title={t("gallery.gone")} onRetry={again} /> : null;
  // A click does not focus a button in every browser, and the viewer gives the focus back to whatever had it.
  const show = (button: HTMLButtonElement, start: ViewerStart) => {
    button.focus();
    setOpen(start);
  };
  const all = row.listing.images;
  const photos = all.filter((image) => image.kind === "photo");
  const plans = all.filter((image) => image.kind === "floorplan");
  const viewer = open ? <Viewer title={row.listing.title} images={all} start={open} onClose={() => setOpen(null)} /> : null;
  if (part === "cover") {
    // The list carries the cover alone; the other pictures arrive with the detail.
    const cover = photos[0] ?? (row.coverUrl ? { url: row.coverUrl, copyPath: row.coverCopyPath, caption: null } : null);
    if (!cover) return null;
    const count = [
      photos.length ? plural(photos.length, "gallery.photos.one", "gallery.photos.other") : null,
      plans.length ? plural(plans.length, "gallery.plans.one", "gallery.plans.other") : null,
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <div className="lp-cover">
        <button
          type="button"
          className="shot"
          // The label replaces the button's content as its name, so it has to carry the visible count.
          aria-label={[cover.caption ?? t("gallery.imageNumber", { number: 1 }), count].filter(Boolean).join(", ")}
          disabled={!photos.length && !plans.length}
          onClick={(event) => show(event.currentTarget, { kind: photos.length ? "photo" : "floorplan", index: 0 })}
        >
          <Picture image={cover} onGone={lost(cover.url)} />
          {count ? <span className="lp-count">{count}</span> : null}
        </button>
        {failed}
        {fromPortal(photos) ? <p className="meta">{t("gallery.portalNote")}</p> : null}
        {viewer}
      </div>
    );
  }
  if (plans.length === 0) return null;
  return (
    <section className="block">
      <h3>{t("gallery.floorPlans")}</h3>
      <div className="plans">
        {plans.map((image, index) => (
          <button key={image.url} type="button" className="shot" onClick={(event) => show(event.currentTarget, { kind: "floorplan", index })} aria-label={image.caption ?? t("gallery.imageNumber", { number: index + 1 })}>
            <Picture image={image} onGone={lost(image.url)} />
            {image.caption ? <span>{image.caption}</span> : null}
          </button>
        ))}
      </div>
      {failed}
      {/* The cover carries this note. When it does not, the plans must say it themselves. */}
      {fromPortal(plans) && !fromPortal(photos) ? <p className="meta">{t("gallery.portalNote")}</p> : null}
      {viewer}
    </section>
  );
}
