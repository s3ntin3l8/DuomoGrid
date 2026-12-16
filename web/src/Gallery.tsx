import { useEffect, useState } from "react";
import type { DeskListing } from "./api";
import { StoredImage } from "./StoredImage";

type Image = DeskListing["listing"]["images"][number];
type Open = { list: Image[]; index: number } | null;

const GONE = "Image no longer available";
const PORTAL_NOTE = "Images load from the portal and disappear when the listing is taken down.";

function Picture({ image }: { image: Image }) {
  return <StoredImage copyPath={image.copyPath} url={image.url} alt={image.caption ?? ""} goneText={GONE} />;
}

function fromPortal(images: Image[]): boolean {
  return images.some((image) => !image.copyPath);
}

function Lightbox({ open, onClose, onStep }: { open: NonNullable<Open>; onClose: () => void; onStep: (by: number) => void }) {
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
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={image.caption ?? "Image"} onClick={onClose}>
      <figure onClick={(event) => event.stopPropagation()}>
        <Picture image={image} />
        <figcaption>
          {image.caption ? `${image.caption} · ` : ""}
          {open.index + 1} of {open.list.length}
        </figcaption>
        <div className="row-actions">
          <button className="quiet" type="button" onClick={() => onStep(-1)} disabled={open.list.length < 2}>
            Previous
          </button>
          <button className="quiet" type="button" onClick={() => onStep(1)} disabled={open.list.length < 2}>
            Next
          </button>
          <a href={image.url} target="_blank" rel="noreferrer noopener">
            Open the original
          </a>
          <button className="primary" type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </figure>
    </div>
  );
}

/** Photos as a strip under the title, floor plans as their own block. Both open in the same lightbox. */
export function Gallery({ row, part }: { row: DeskListing; part: "photos" | "floorplans" }) {
  const [open, setOpen] = useState<Open>(null);
  const all = row.listing.images;
  const list = all.filter((image) => (part === "photos" ? image.kind === "photo" : image.kind === "floorplan"));
  if (list.length === 0) return null;
  const step = (by: number) => setOpen((current) => (current ? { ...current, index: (current.index + by + current.list.length) % current.list.length } : current));
  const strip = (
    <div className={part === "photos" ? "strip" : "plans"}>
      {list.map((image, index) => (
        <button key={image.url} type="button" className="shot" onClick={() => setOpen({ list, index })} aria-label={image.caption ?? `Image ${index + 1}`}>
          <Picture image={image} />
          {part === "floorplans" && image.caption ? <span>{image.caption}</span> : null}
        </button>
      ))}
    </div>
  );
  const lightbox = open ? <Lightbox open={open} onClose={() => setOpen(null)} onStep={step} /> : null;
  if (part === "photos") {
    return (
      <>
        {strip}
        {fromPortal(list) ? <p className="meta">{PORTAL_NOTE}</p> : null}
        {lightbox}
      </>
    );
  }
  return (
    <section className="block">
      <h3>Floor plans</h3>
      {strip}
      {/* The photo strip carries this note. When it does not, the plans must say it themselves. */}
      {fromPortal(list) && !fromPortal(all.filter((image) => image.kind === "photo")) ? <p className="meta">{PORTAL_NOTE}</p> : null}
      {lightbox}
    </section>
  );
}
