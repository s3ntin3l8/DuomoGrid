/** Synthetic bodies in the shape the BfG's map answers with. */
export const zone = (likelihood: string) =>
  `<FIELDS OBJECTID="1" Shape="Polygon" LikelihoodOfOccurrence="${likelihood}" NaturalHazardCategory="flood" SpecificHazardType="fluvial"></FIELDS>`;

export const answer = (...zones: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n\n<FeatureInfoResponse xmlns:esri_wms="http://www.esri.com/wms" xmlns="http://www.esri.com/wms">\n${zones.join("\n")}</FeatureInfoResponse>\n`;
