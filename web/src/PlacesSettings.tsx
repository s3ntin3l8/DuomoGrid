import { useEffect, useRef, useState, type FormEvent } from "react";
import { LazyMap } from "./LazyMap";
import { ApiError, savePlaces, type Place } from "./api";
import { failure, say, t, type Message } from "./i18n";
import { AREA_ZOOM, TOWN_ZOOM } from "./mapModel";
import { PLACES_MAX } from "./places";
import { Button } from "./ui/Button";
import { Field } from "./ui/Field";
import { useSaveToast } from "./ui/Toast";
import { usePressed } from "./ui/usePressed";
import "./people.css";

type Draft = Omit<Place, "id"> & { id?: string };
/** Whose point the map is for: a saved place, or the one about to be added. */
type Target = { id: string | null; name: string };

/** The settings card: add, rename and remove places, and set a point by moving the map under a crosshair. */
export function PlacesSettings({ token, places, onChanged }: { token: string; places: Place[]; onChanged: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [target, setTarget] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<Message | null>(null);
  const toast = useSaveToast();
  const map = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (target) map.current?.scrollIntoView?.({ block: "nearest" });
  }, [target?.id, target?.name]);

  /** Saves the whole list. Undo puts the one before it back, ids and all. */
  async function write(next: Draft[]) {
    setBusy(true);
    setRefused(null);
    try {
      await savePlaces(token, next);
      await onChanged();
      toast.saved({
        undo: () =>
          void savePlaces(token, places)
            .then(onChanged)
            .catch(() => toast.failed()),
      });
    } finally {
      setBusy(false);
    }
  }

  /** A refusal the field can explain goes there; anything else to the toast. */
  function change(next: Draft[]) {
    void write(next).catch((reason: unknown) => {
      if (reason instanceof ApiError && reason.status === 400) setRefused(failure(reason, "toast.failed"));
      else toast.failed({ retry: () => change(next) });
    });
  }

  async function setPoint(latitude: number, longitude: number) {
    if (!target) return;
    const point = { latitude, longitude };
    await write(
      target.id === null
        ? [...places, { name: target.name, ...point }]
        : places.map((place) => (place.id === target.id ? { ...place, ...point } : place)),
    );
    if (target.id === null) setName("");
    setTarget(null);
  }

  function add(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) setTarget({ id: null, name: name.trim() });
  }

  // The place's own point, else the neighbourhood of another one. There is no geocoder.
  const current = places.find((place) => place.id === target?.id);
  const near = current ?? places[0];
  const view = near ? { latitude: near.latitude, longitude: near.longitude, zoom: current ? TOWN_ZOOM : AREA_ZOOM } : null;

  return (
    <>
      <h2>{t("places.title")}</h2>
      <p className="meta">{t("places.intro")}</p>
      {places.length === 0 ? <p className="meta">{t("places.none")}</p> : null}
      {places.map((place) => (
        // Keyed by the name too, so the field takes over a rename made elsewhere or undone.
        <PlaceRow
          key={`${place.id}:${place.name}`}
          place={place}
          busy={busy}
          onRename={(next) => change(places.map((item) => (item.id === place.id ? { ...item, name: next } : item)))}
          onMove={() => setTarget({ id: place.id, name: place.name })}
          onRemove={() => {
            if (target?.id === place.id) setTarget(null);
            change(places.filter((item) => item.id !== place.id));
          }}
        />
      ))}
      {refused ? (
        <p className="error" role="alert">
          {say(refused)}
        </p>
      ) : null}
      {places.length < PLACES_MAX ? (
        <form className="person-add" onSubmit={add}>
          <Field label={t("places.newName")} value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
          <Button type="submit" variant="quiet" disabled={busy || !name.trim()}>
            {t("places.choosePoint")}
          </Button>
        </form>
      ) : (
        <p className="meta">{t("places.full", { max: PLACES_MAX })}</p>
      )}
      {target ? (
        <div ref={map}>
          <LazyMap
            key={target.id ?? "new"}
            single
            rows={[]}
            selectedId={null}
            onSelect={() => {}}
            onMove={() => {}}
            placing={{ id: target.id ?? "new", title: target.name, where: "", view }}
            onPlace={setPoint}
            onCancelPlacing={() => setTarget(null)}
          />
        </div>
      ) : null}
    </>
  );
}

function PlaceRow({
  place,
  busy,
  onRename,
  onMove,
  onRemove,
}: {
  place: Place;
  busy: boolean;
  onRename: (name: string) => void;
  onMove: () => void;
  onRemove: () => void;
}) {
  const [name, setName] = useState(place.name);
  const [pressed, press] = usePressed<"rename" | "remove">(busy);
  return (
    <div className="person-row place-row">
      <form
        className="person-add"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim() || name.trim() === place.name) return;
          press("rename");
          onRename(name.trim());
        }}
      >
        <Field label={t("places.name", { name: place.name })} value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
        <Button type="submit" variant="quiet" disabled={busy || !name.trim() || name.trim() === place.name} aria-busy={pressed === "rename" || undefined}>
          {t("people.rename")}
        </Button>
      </form>
      <div className="row-actions">
        <Button variant="quiet" disabled={busy} aria-label={t("places.moveNamed", { name: place.name })} onClick={onMove}>
          {t("places.move")}
        </Button>
        <Button
          variant="quiet"
          disabled={busy}
          aria-busy={pressed === "remove" || undefined}
          aria-label={t("people.removeNamed", { name: place.name })}
          onClick={() => {
            press("remove");
            onRemove();
          }}
        >
          {t("people.remove")}
        </Button>
      </div>
    </div>
  );
}
