import { build } from "esbuild";

const { metafile } = await build({
  entryPoints: [
    "src/domain/analyze.ts",
    "src/domain/compare.ts",
    "src/domain/rent-vs-buy.ts",
    "src/domain/max-offer.ts",
    "src/domain/history.ts",
    "src/domain/ingest.ts",
    "src/domain/describe.ts",
    "src/domain/district-band.ts",
  ],
  bundle: true,
  platform: "neutral",
  outdir: "dist",
  write: false,
  metafile: true,
});

for (const excluded of [
  "src/domain/ai.ts",
  "src/domain/market-rates.ts",
  "src/domain/energy-prices.ts",
  "src/domain/bodenrichtwert.ts",
  "src/services/description-extraction.ts",
  "src/services/district-band-file.ts",
]) {
  if (Object.hasOwn(metafile.inputs, excluded)) {
    throw new Error(`The neutral domain bundle depends on ${excluded}`);
  }
}
