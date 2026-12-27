import * as maplibregl from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { Failed } from "./ui/LoadState";
import { useCallback, useContext, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { DeskListing } from "./api";
import { eur, perM2Text } from "./format";
import { t, useLanguage } from "./i18n";
import { clustersOf, pinLook, shownScore, splitByPoint, spreadOffsets, type MapView } from "./mapModel";
import { PlacingBar } from "./PlacingBar";
import { useTheme, type Theme } from "./theme";
import { DeskPlaces } from "./places";

maplibregl.setWorkerUrl(workerUrl);

/** The map style of each theme. Both come from the same tiles. */
export const MAP_STYLES: Record<Theme, string> = {
  light: "https://tiles.openfreemap.org/styles/liberty",
  dark: "https://tiles.openfreemap.org/styles/dark",
};
/** About how much of the map's lower edge the card of a chosen listing covers. */
const CARD_HEIGHT = 220;

/** How far one arrow key moves the map while a point is placed, in screen pixels. Shift makes it ten times that. */
const PLACE_STEP = 10;

/** The listing whose point is being placed by hand. */
export type Placing = {
  id: string;
  title: string;
  /** Street and town, as published. */
  where: string;
  /** Where the map starts, or `null` to keep its view. */
  view: MapView | null;
};

/**
 * A DOM node, not HTML: the title is listing text as published.
 * The score band is a class name from a fixed set, never from the payload.
 */
function text(value: string, className?: string): HTMLElement {
  const node = document.createElement(className ? "span" : "div");
  if (className) node.className = className;
  node.textContent = value;
  return node;
}

/** The pin: a badge with the score. An approximate point gets a hollow ring, not just another colour. */
function markerElement(row: DeskListing): HTMLElement {
  const { className, label } = pinLook(row);
  const element = document.createElement("button");
  element.type = "button";
  element.className = `map-pin ${className}`;
  if (row.listing.locationPrecision === "approximate") element.classList.add("approximate");
  element.setAttribute("aria-label", `${row.listing.title}. ${pinSummary(row)}`);
  element.append(text(label, "map-pin-label"));
  return element;
}

/** One line of the most important facts, used on the pin's tooltip and in its accessible name. */
function pinSummary(row: DeskListing): string {
  const buy = row.listing.offer === "buy";
  const price = eur(row.listing.priceEur);
  const perM2 = perM2Text(buy, buy ? row.analysis.pricePerLivingM2 : row.analysis.rentPerM2);
  const shown = shownScore(row);
  const score = shown == null ? (buy ? t("map.pinNotScored") : t("map.pinRent")) : t("map.pinScore", { score: shown });
  return [price, perM2, score].filter(Boolean).join(" · ");
}

/** The hover preview. Short: the title, the price and the score. */
function tooltipNode(row: DeskListing): HTMLElement {
  const node = document.createElement("div");
  node.className = "map-tooltip";
  node.append(text(row.listing.title, "map-tooltip-title"));
  const buy = row.listing.offer === "buy";
  const perM2 = perM2Text(buy, buy ? row.analysis.pricePerLivingM2 : row.analysis.rentPerM2);
  node.append(text([eur(row.listing.priceEur), perM2].filter(Boolean).join(" · "), "map-tooltip-meta"));
  const shown = shownScore(row);
  const score = shown == null ? null : t("map.tooltipScore", { score: shown });
  if (score) node.append(text(score, "map-tooltip-score"));
  return node;
}

/** One of the household's places: a small square, so it is never taken for a listing. */
function placeElement(name: string): HTMLElement {
  const element = document.createElement("div");
  element.className = "map-place";
  element.setAttribute("role", "img");
  element.setAttribute("aria-label", t("places.marker", { name }));
  element.title = name;
  return element;
}

/** The point a listing is stored at, for a pin that is moved back after a failed save. */
function previousPoint(rows: DeskListing[], id: string): [number, number] | null {
  const row = rows.find((item) => item.id === id);
  if (row?.listing.longitude == null || row.listing.latitude == null) return null;
  return [row.listing.longitude, row.listing.latitude];
}

export function ListingMap({
  rows,
  selectedId,
  onSelect,
  onMove,
  placing = null,
  onPlace,
  onCancelPlacing,
  children,
  single = false,
  onRetry,
}: {
  rows: DeskListing[];
  /** The listing chosen in the list or on the map. Its pin is highlighted. */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onMove: (id: string, latitude: number, longitude: number) => void;
  /** Set while a point is placed: the person moves the map under a crosshair, and the pins only show where they are. */
  placing?: Placing | null;
  /** Saves the point under the crosshair. It rejects when the save failed. */
  onPlace?: (latitude: number, longitude: number) => Promise<void>;
  onCancelPlacing?: () => void;
  /** Floats over the map: the chosen listing's card. */
  children?: ReactNode;
  /** One listing's own small map: a fixed height, and no score in the legend. */
  single?: boolean;
  /** Makes the map again after it could not be shown. */
  onRetry?: () => void;
}) {
  const language = useLanguage();
  const theme = useTheme();
  /** The theme whose style the map has. */
  const styled = useRef(theme);
  /** True once the map has loaded. `map.loaded()` is false again while a new style or tiles load. */
  const ready = useRef(false);
  const places = useContext(DeskPlaces);
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markers = useRef(new Map<string, maplibregl.Marker>());
  const tooltips = useRef(new Map<string, maplibregl.Popup>());
  const signatures = useRef(new Map<string, string>());
  /** The listing's own point, which a spread pin does not change. */
  const truth = useRef(new Map<string, [number, number]>());
  const fitted = useRef("");
  /** Makes the fit of the listings again. Null once the view is the person's, or follows a chosen pin. */
  const refit = useRef<(() => void) | null>(null);
  const onSelectRef = useRef(onSelect);
  const onMoveRef = useRef(onMove);
  const rowsRef = useRef(rows);
  const selectedRef = useRef(selectedId);
  const placingRef = useRef(placing);
  /** A listing just placed: its new pin must not move the view the person chose. */
  const placed = useRef<string | null>(null);
  const [unavailable, setUnavailable] = useState("");
  /** There is no map at all, unlike one that only failed to load a part. */
  const [noMap, setNoMap] = useState(false);
  onSelectRef.current = onSelect;
  onMoveRef.current = onMove;
  rowsRef.current = rows;
  selectedRef.current = selectedId;
  placingRef.current = placing;
  const placingId = placing?.id ?? null;

  /** A second choice of the same pin closes its card. */
  const toggle = useCallback((id: string) => {
    if (!placingRef.current) onSelectRef.current(id === selectedRef.current ? null : id);
  }, []);

  /**
   * Pins that sit on top of each other hide their scores. This pushes the ones that
   * overlap apart on the screen. It moves the drawn pin only, through the marker's own
   * offset, so the point it stands for is unchanged and a drag still ends on the
   * coordinates the user dropped it on.
   */
  const spread = useCallback((map: maplibregl.Map) => {
    const live = [...markers.current.entries()].map(([id, marker]) => {
      const at = truth.current.get(id);
      if (!at) return null;
      const point = map.project(at);
      return { id, marker, x: point.x, y: point.y };
    });
    const entries = live.filter((entry): entry is NonNullable<typeof entry> => entry !== null);
    if (entries.length === 0) return;
    for (const cluster of clustersOf(entries)) {
      // A pin on its own goes back to its point. A zoom that pulls a group apart
      // must not leave the old spread in place.
      const offsets = cluster.length < 2 ? [{ dx: 0, dy: 0 }] : spreadOffsets(cluster.length);
      // The first slots are the ring. A pile past nine shares the building, so the
      // highest scores take the visible slots and the lowest are the hidden ones.
      const scoreOf = (id: string) => rowsRef.current.find((item) => item.id === id)?.analysis.score ?? -1;
      const ordered = [...cluster].sort((left, right) => scoreOf(right.id) - scoreOf(left.id));
      ordered.forEach((entry, index) => {
        const { dx, dy } = offsets[index] ?? { dx: 0, dy: 0 };
        entry.marker.setOffset([dx, dy]);
      });
    }
  }, []);

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container,
        style: MAP_STYLES[styled.current],
        center: [11.4, 48.7],
        zoom: 6,
        // The controls' own tooltips. The language is chosen on another screen, so it cannot change under an open map.
        locale: {
          "NavigationControl.ZoomIn": t("map.zoomIn"),
          "NavigationControl.ZoomOut": t("map.zoomOut"),
          "Map.Title": t("map.title"),
          "Marker.Title": t("map.marker"),
          "Popup.Close": t("map.popupClose"),
          "AttributionControl.ToggleAttribution": t("map.attribution"),
        },
      });
    } catch (error: unknown) {
      // No WebGL, for one. The list beside the map has to stay usable.
      setUnavailable(error instanceof Error ? error.message : t("map.loadFailed"));
      setNoMap(true);
      return;
    }
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    let gone = false;
    map.on("error", (event) => {
      if (gone || ("sourceId" in event && event.sourceId)) return;
      const message = event.error instanceof Error ? event.error.message : t("map.loadFailed");
      setUnavailable(message);
    });
    // A click on a pin chooses it, one on the bare map lets go. MapLibre sends none after a drag.
    map.on("click", (event) => {
      if (placingRef.current) return;
      const target = event.originalEvent.target as Element;
      // A place's square has nothing to choose, and it is not the bare map.
      if (target.closest?.(".map-place")) return;
      const hit = [...markers.current].find(([, marker]) => marker.getElement().contains(target));
      if (hit) toggle(hit[0]);
      else onSelectRef.current(null);
    });
    // "load" fires once, and `loaded()` is false again while tiles arrive.
    map.once("load", () => {
      ready.current = true;
    });
    mapRef.current = map;
    // Only the person's own moves carry an event: a resize does not.
    map.on("movestart", (event) => {
      if ("originalEvent" in event && event.originalEvent) refit.current = null;
    });
    // MapLibre skips its observer's first report, so a box that gained its width after the map was made stays narrow.
    // A fit that nobody has moved away from is made again: a bar above the map changes its height after the first one.
    const sized =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => {
            map.resize();
            // Not to pins that are gone. The fit is kept for when the same ones come back.
            if (markers.current.size > 0) refit.current?.();
          })
        : null;
    sized?.observe(container);
    return () => {
      gone = true;
      ready.current = false;
      sized?.disconnect();
      markers.current.forEach((marker) => marker.remove());
      markers.current.clear();
      tooltips.current.forEach((tooltip) => tooltip.remove());
      tooltips.current.clear();
      signatures.current.clear();
      refit.current = null;
      fitted.current = "";
      map.remove();
      mapRef.current = null;
    };
  }, [toggle]);

  // A new style keeps the camera, and the pins and cards are elements of their own, so they stay.
  useEffect(() => {
    if (styled.current === theme) return;
    styled.current = theme;
    mapRef.current?.setStyle(MAP_STYLES[theme]);
  }, [theme]);

  // Before the pins, so a fresh map is at the town when they arrive. The map takes the focus, so the arrow keys move it.
  useEffect(() => {
    const map = mapRef.current;
    const target = placingRef.current;
    if (!map || !target) return;
    // While a point is placed the view is the person's.
    refit.current = null;
    if (target.view) map.jumpTo({ center: [target.view.longitude, target.view.latitude], zoom: target.view.zoom });
    map.getCanvas().focus({ preventScroll: true });
  }, [placingId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const sync = () => {
      const pins = splitByPoint(rows).placed;
      const ids = new Set(pins.map((row) => row.id));
      for (const [id, marker] of markers.current) {
        if (!ids.has(id)) {
          tooltips.current.get(id)?.remove();
          tooltips.current.delete(id);
          marker.remove();
          markers.current.delete(id);
          signatures.current.delete(id);
          truth.current.delete(id);
        }
      }
      for (const row of pins) {
        const latitude = row.listing.latitude;
        const longitude = row.listing.longitude;
        if (latitude == null || longitude == null) continue;
        const next: [number, number] = [longitude, latitude];
        const approximate = row.listing.locationPrecision === "approximate";
        const { className, label } = pinLook(row);
        // The pin's look and texts are baked into its element, so a pin whose score band or language moved is replaced.
        const locked = placingId !== null;
        const signature = `${className}:${label}:${approximate}:${language}:${locked}`;
        let marker = markers.current.get(row.id);
        if (marker && signatures.current.get(row.id) !== signature) {
          tooltips.current.get(row.id)?.remove();
          tooltips.current.delete(row.id);
          marker.remove();
          markers.current.delete(row.id);
          marker = undefined;
        }
        if (!marker) {
          const id = row.id;
          signatures.current.set(id, signature);
          truth.current.set(id, next);
          // The tooltip reads the row as it is now, not as it was when the pin was made.
          const currentRow = () => rowsRef.current.find((item) => item.id === id) ?? row;
          marker = new maplibregl.Marker({ draggable: !locked, element: markerElement(row), anchor: "bottom" })
            .setLngLat(next)
            .addTo(map);
          const element = marker.getElement();
          if (locked) element.tabIndex = -1;
          const hideTooltip = () => {
            tooltips.current.get(id)?.remove();
            tooltips.current.delete(id);
          };
          element.classList.toggle("on", id === selectedRef.current);
          element.addEventListener("mouseenter", () => {
            if (selectedRef.current === id || placingRef.current) return;
            hideTooltip();
            const at = marker?.getLngLat();
            if (!at) return;
            const shift = marker?.getOffset();
            const tooltip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: [shift?.x ?? 0, (shift?.y ?? 0) - 28], className: "map-tooltip-popup" })
              .setLngLat(at)
              .setDOMContent(tooltipNode(currentRow()));
            tooltip.addTo(map);
            tooltips.current.set(id, tooltip);
          });
          element.addEventListener("mouseleave", hideTooltip);
          // The keyboard reaches every pin, also one outside the part of the map on screen: bring that one into view.
          element.addEventListener("focus", () => {
            const at = marker?.getLngLat();
            if (!at || !element.matches(":focus-visible")) return;
            const pin = element.getBoundingClientRect();
            const stage = map.getContainer().getBoundingClientRect();
            if (pin.top < stage.top || pin.bottom > stage.bottom || pin.left < stage.left || pin.right > stage.right) {
              refit.current = null;
              map.panTo(at, { animate: false });
            }
          });
          // The card takes the pin's place as the preview. Enter, Space and a screen reader send a click with no
          // pointer, which the map must not see a second time.
          element.addEventListener("click", (event) => {
            hideTooltip();
            if (event.detail !== 0) return;
            event.stopPropagation();
            toggle(id);
          });
          const savePoint = () => {
            const at = marker?.getLngLat();
            if (!at) return;
            const previous = previousPoint(rowsRef.current, id);
            if (previous && Math.abs(previous[0] - at.lng) < 1e-8 && Math.abs(previous[1] - at.lat) < 1e-8) return;
            onMoveRef.current(id, at.lat, at.lng);
          };
          element.addEventListener("keydown", (event) => {
            if (placingRef.current) return;
            // A held key repeats. One press is one choice, or the card flickers.
            if ((event.key === "Enter" || event.key === " ") && event.repeat) {
              event.preventDefault();
              return;
            }
            // Escape closes the card. The focus stays on the pin.
            if (event.key === "Escape") {
              event.stopPropagation();
              if (selectedRef.current === id) onSelectRef.current(null);
              return;
            }
            // A pin with its own element cannot be dragged with the arrow keys, so the
            // keyboard moves it here. One press is one screen pixel; shift makes it ten.
            // stopPropagation keeps the map from panning (and Shift+Arrow from rotating).
            // The save waits for the key to be released, so holding the key does not
            // write a point on every repeat.
            // Alt+Left is the browser's Back, so a modified arrow is left to the browser.
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            const pixels = event.shiftKey ? 10 : 1;
            const deltas: Record<string, [number, number]> = {
              ArrowUp: [0, -pixels],
              ArrowDown: [0, pixels],
              ArrowLeft: [-pixels, 0],
              ArrowRight: [pixels, 0],
            };
            const delta = deltas[event.key];
            if (!delta || !marker) return;
            event.preventDefault();
            event.stopPropagation();
            const at = marker.getLngLat();
            const point = map.project(at);
            const moved = map.unproject([point.x + delta[0], point.y + delta[1]]);
            const nextPoint: [number, number] = [moved.lng, moved.lat];
            marker.setLngLat(nextPoint);
            truth.current.set(id, nextPoint);
          });
          element.addEventListener("keyup", (event) => {
            if (!event.key.startsWith("Arrow")) return;
            event.stopPropagation();
            savePoint();
          });
          element.addEventListener("blur", savePoint);
          marker.on("dragend", () => {
            const at = marker?.getLngLat();
            if (!at) return;
            onMoveRef.current(id, at.lat, at.lng);
          });
          markers.current.set(row.id, marker);
        } else {
          // The stored point moved, so the pin's own point moves with it.
          truth.current.set(row.id, next);
          const at = marker.getLngLat();
          if (Math.abs(at.lat - latitude) > 1e-8 || Math.abs(at.lng - longitude) > 1e-8) marker.setLngLat(next);
        }
      }
      spread(map);
      const key = pins.map((row) => row.id).sort().join(",");
      if (key !== fitted.current && pins.length > 0) {
        const target = placingRef.current;
        // While a point is placed the view is the person's: only a map that has none of its own yet is fitted.
        const hold = target !== null && (target.view !== null || fitted.current !== "");
        const justPlaced = placed.current !== null && ids.has(placed.current);
        fitted.current = key;
        if (justPlaced) placed.current = null;
        if (!hold && !justPlaced) {
          const bounds = new maplibregl.LngLatBounds();
          for (const row of pins) {
            if (row.listing.longitude != null && row.listing.latitude != null) {
              bounds.extend([row.listing.longitude, row.listing.latitude]);
            }
          }
          const fit = () => {
            const only = pins.length === 1 ? pins[0]?.listing : null;
            if (only?.longitude != null && only.latitude != null) map.jumpTo({ center: [only.longitude, only.latitude], zoom: 13 });
            else map.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: 0 });
          };
          fit();
          refit.current = fit;
          // The fit changed the zoom, so the pins have to be spread again. It has already ended: there is nothing to wait for.
          spread(map);
        }
      }
      // For the visual check: the pins are on the map and the view is set.
      if (host.current) host.current.dataset.synced = "true";
    };
    if (ready.current || map.loaded()) sync();
    else {
      // An earlier pass, over no rows yet, may have said the pins were on the map.
      delete host.current?.dataset.synced;
      map.once("load", sync);
    }
    const onMoveEnd = () => spread(map);
    map.on("moveend", onMoveEnd);
    return () => {
      map.off("load", sync);
      map.off("moveend", onMoveEnd);
    };
  }, [rows, spread, language, toggle, placingId]);

  // Not part of the fit or the spread: the view and the pins belong to the listings.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const squares = places.map((place) => {
      const square = new maplibregl.Marker({ element: placeElement(place.name) }).setLngLat([place.longitude, place.latitude]).addTo(map);
      // MapLibre makes a marker focusable. There is nothing to do with this one.
      square.getElement().tabIndex = -1;
      // Right after the canvas, so every pin and overlay is drawn over it.
      map.getCanvas().after(square.getElement());
      return square;
    });
    return () => squares.forEach((square) => square.remove());
  }, [places, language]);

  useEffect(() => {
    for (const [id, marker] of markers.current) marker.getElement().classList.toggle("on", id === selectedId);
    if (!selectedId) return;
    tooltips.current.get(selectedId)?.remove();
    tooltips.current.delete(selectedId);
    const at = truth.current.get(selectedId);
    const map = mapRef.current;
    if (!map || !at) return;
    // The card lies over the lower part, so a pin there or out of view moves above it.
    if (!map.getBounds().contains(at) || map.project(at).y > map.getContainer().clientHeight - CARD_HEIGHT) {
      refit.current = null;
      map.panTo(at, { offset: [0, -CARD_HEIGHT / 2] });
    }
  }, [selectedId]);

  async function setPoint() {
    const map = mapRef.current;
    if (!map || !placing || !onPlace) return;
    const { lat, lng } = map.getCenter();
    placed.current = placing.id;
    try {
      await onPlace(lat, lng);
    } catch (reason: unknown) {
      placed.current = null;
      throw reason;
    }
  }

  /**
   * MapLibre pans 100 px on an arrow key, too coarse for a building. This runs first and takes smaller steps; + and -
   * stay MapLibre's and zoom around the crosshair.
   */
  function panByKey(event: KeyboardEvent<HTMLDivElement>) {
    const map = mapRef.current;
    if (!placing || !map || event.target !== map.getCanvas()) return;
    // Alt+Left is the browser's Back. MapLibre ignores a modified arrow too.
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const step = event.shiftKey ? PLACE_STEP * 10 : PLACE_STEP;
    const deltas: Record<string, [number, number]> = {
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
    };
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault();
    event.stopPropagation();
    map.panBy(delta, { duration: 0 });
  }

  return (
    <section className={single ? "map-panel single" : "map-panel"}>
      {unavailable ? <Failed compact title={t("map.unavailable", { message: unavailable })} onRetry={() => onRetry?.()} /> : null}
      {placing ? (
        <PlacingBar
          key={placing.id}
          title={placing.title}
          where={placing.where}
          disabled={noMap}
          onSet={setPoint}
          onCancel={() => onCancelPlacing?.()}
        />
      ) : null}
      <div className={placing ? "map-stage placing" : "map-stage"} onKeyDownCapture={panByKey}>
        <div ref={host} className="map-canvas" />
        {placing ? <div className="map-crosshair" aria-hidden="true" /> : null}
        {children}
      </div>
      <p className="map-legend">
        {/* One listing's own map has nothing to compare its pin with. */}
        {single ? null : <span>{t("map.legendScore")}</span>}
        {/* A map that only takes a point has no pin to explain. */}
        {single && rows.length === 0 ? null : <span>{t("map.legendHollow")}</span>}
        {places.length > 0 ? <span>{t("map.legendPlace")}</span> : null}
        {placing ? null : <span>{t("map.legendDrag")}</span>}
        <span>{t("map.tiles")}</span>
      </p>
    </section>
  );
}
