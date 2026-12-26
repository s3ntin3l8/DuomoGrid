import { useEffect, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import type { DeskListing } from "./api";
import { plural, t } from "./i18n";
import { Viewer, type ViewerStart } from "./listing/Viewer";
import { useRoute } from "./route";
import { StoredImage } from "./StoredImage";
import { closeInAddress, openInAddress } from "./ui/backToClose";
import { Dialog } from "./ui/Dialog";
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
export function Lightbox({
  open,
  shown = true,
  onClose,
  onStep,
}: {
  open: { list: Viewed[]; index: number };
  /** False while it leaves. */
  shown?: boolean;
  onClose: () => void;
  onStep: (by: number) => void;
}) {
  const image = open.list[open.index];
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowLeft") onStep(-1);
    if (event.key === "ArrowRight") onStep(1);
  }
  if (!image) return null;
  return (
    <Dialog full open={shown} onOpenChange={onClose} title={image.caption ?? t("gallery.image")} onKeyDown={onKeyDown}>
      <div className="lightbox" onClick={onClose}>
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
    </Dialog>
  );
}

/**
 * With `wait`, a moment after it is asked for. A link can name the viewer and the assistant at once; the viewer lies on
 * top, so it has to mount after the panel: back, Escape and the drawing order below 1200 px all go by who came last.
 * The panel stays mounted while closed and takes several commits to appear, so this waits for a timer, not a commit.
 */
function After({ wait, children }: { wait: boolean; children: ReactNode }) {
  const [ready, setReady] = useState(!wait);
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setReady(true));
    return () => clearTimeout(timer);
  }, [ready]);
  return ready ? children : null;
}

/** The cover or floor plan that was pressed to open the viewer, until the viewer has taken it over. */
let pressed: HTMLElement | null = null;

function OpenedViewer(props: Omit<ComponentProps<typeof Viewer>, "returnFocus">) {
  const [opener] = useState(() => ({ current: pressed }));
  useEffect(() => {
    pressed = null;
  }, []);
  return <Viewer {...props} returnFocus={opener} />;
}

/** The full-screen viewer, when the address names a picture the listing has. */
export function ListingViewer({ row }: { row: DeskListing }) {
  const { photo, ask } = useRoute().route;
  const all = row.listing.images;
  const photos = all.filter((image) => image.kind === "photo").length;
  const plans = all.filter((image) => image.kind === "floorplan").length;
  const named = photo && photo <= photos + plans ? photo : null;
  // It stays after the name has left the address, so that it can leave; `times` starts each opening afresh.
  const [viewing, setViewing] = useState<{ photo: number; open: boolean; times: number } | null>(null);
  if (named ? !viewing?.open || viewing.photo !== named : viewing?.open) {
    setViewing(named ? { photo: named, open: true, times: (viewing?.times ?? 0) + 1 } : { ...viewing!, open: false });
  }
  if (!viewing) return null;
  const start: ViewerStart =
    viewing.photo > photos ? { kind: "floorplan", index: viewing.photo - photos - 1 } : { kind: "photo", index: viewing.photo - 1 };
  return (
    <After key={viewing.times} wait={ask === true}>
      <OpenedViewer open={viewing.open} title={row.listing.title} images={all} start={start} onClose={() => closeInAddress("photo")} />
    </After>
  );
}

/** The cover with the number of pictures, or the floor plans as their own block. Both open the full-screen viewer. */
export function Gallery({ row, part }: { row: DeskListing; part: "cover" | "floorplans" }) {
  /** How to load again each picture that neither address gave. */
  const [gone, setGone] = useState(new Map<string, () => void>());
  const lost = (url: string) => (retry: () => void) => setGone((held) => new Map(held).set(url, retry));
  const again = () => {
    gone.forEach((retry) => retry());
    setGone(new Map());
  };
  const failed = gone.size > 0 ? <Failed compact title={t("gallery.gone")} onRetry={again} /> : null;
  // A click does not focus a button in every browser, and the viewer gives the focus back to whatever had it.
  const show = (button: HTMLButtonElement, number: number) => {
    button.focus();
    pressed = button;
    openInAddress("photo", String(number));
  };
  const all = row.listing.images;
  const photos = all.filter((image) => image.kind === "photo");
  const plans = all.filter((image) => image.kind === "floorplan");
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
          onClick={(event) => show(event.currentTarget, 1)}
        >
          <Picture image={cover} onGone={lost(cover.url)} />
          {count ? <span className="lp-count">{count}</span> : null}
        </button>
        {failed}
        {fromPortal(photos) ? <p className="meta">{t("gallery.portalNote")}</p> : null}
      </div>
    );
  }
  if (plans.length === 0) return null;
  return (
    <section className="block">
      <h3>{t("gallery.floorPlans")}</h3>
      <div className="plans">
        {plans.map((image, index) => (
          <button key={image.url} type="button" className="shot" onClick={(event) => show(event.currentTarget, photos.length + index + 1)} aria-label={image.caption ?? t("gallery.imageNumber", { number: index + 1 })}>
            <Picture image={image} onGone={lost(image.url)} />
            {image.caption ? <span>{image.caption}</span> : null}
          </button>
        ))}
      </div>
      {failed}
      {/* The cover carries this note. When it does not, the plans must say it themselves. */}
      {fromPortal(plans) && !fromPortal(photos) ? <p className="meta">{t("gallery.portalNote")}</p> : null}
    </section>
  );
}
