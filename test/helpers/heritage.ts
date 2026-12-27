/** Synthetic answers in the shape of the BLfD's `text/plain` GetFeatureInfo. */
export const NOTHING = "GetFeatureInfo results:\n\n  Search returned no results.\n";

export function layer(name: string, ...features: Record<string, string>[]): string {
  const blocks = features.map((keys, index) =>
    [`  Feature ${index + 1}: `, ...Object.entries(keys).map(([key, value]) => `    ${key} = '${value}'`)].join("\n"),
  );
  return `Layer '${name}'\n${blocks.join("\n")}\n`;
}

export const answer = (...layers: string[]): string => `GetFeatureInfo results:\n\n${layers.join("\n")}`;
