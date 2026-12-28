import type { correctionsEn } from "./corrections.en";

/** The texts of a corrected fact in the correction form, spread into `de.ts`. */
export const correctionsDe: Record<keyof typeof correctionsEn, string> = {
  "corrections.portalSays": "Von dir korrigiert. Das Portal nennt {value}.",
  "corrections.portalNone": "Von dir korrigiert. Das Portal nennt keinen Wert.",
  "corrections.usePortal": "Wert des Portals verwenden",
  "corrections.usePortalFor": "Wert des Portals verwenden: {field}",
  "corrections.squareMetres": "{value} m²",
  "corrections.euro": "{value} Euro",
  "corrections.percent": "{value} Prozent",
  "corrections.energyKwh": "{value} kWh/m²·a",
};
