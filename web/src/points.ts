import type { SaveToast } from "./ui/Toast";
import { createAutoSaver } from "./ui/useAutoSave";

/** Where a listing's pin stands. */
export type Point = { latitude: number; longitude: number; approximate: boolean };

export function samePoint(left: Point | null, right: Point | null): boolean {
  return left?.latitude === right?.latitude && left?.longitude === right?.longitude;
}

/**
 * Whether going back to `previous` restores it. The server takes a moved point as exact, so an
 * approximate one cannot be put back as it was.
 */
export function restorable(previous: Point | null): boolean {
  return !previous?.approximate;
}

/** The saving of one dragged pin. */
export function createPinSaver(
  initial: Point,
  save: (point: { latitude: number; longitude: number }) => Promise<void>,
  show: (point: { latitude: number; longitude: number }) => void,
  toast: SaveToast,
) {
  return createAutoSaver<Point>(
    initial,
    () => ({
      save: ({ latitude, longitude }) => save({ latitude, longitude }),
      isEqual: samePoint,
      canUndo: restorable,
    }),
    ({ latitude, longitude }) => show({ latitude, longitude }),
    toast,
  );
}
