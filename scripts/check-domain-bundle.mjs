import { readdir, readFile } from "node:fs/promises";
import { build } from "esbuild";

const excludedFiles = [
  "src/domain/ai.ts",
  "src/domain/market-rates.ts",
  "src/domain/genesis.ts",
  "src/domain/energy-prices.ts",
  "src/domain/construction-index.ts",
  "src/domain/heating-oil.ts",
  "src/domain/zip.ts",
  "src/domain/bodenrichtwert.ts",
  "src/services/description-extraction.ts",
  "src/services/district-band-file.ts",
  "src/services/census-rent-file.ts",
];

// Some domain modules depend on the excluded network adapters. Check their
// direct imports even though they are outside the neutral bundle.
for (const name of await readdir("src/domain", { recursive: true })) {
  const file = `src/domain/${name}`;
  if (!file.endsWith(".ts") || excludedFiles.includes(file)) continue;
  const source = await readFile(file, "utf8");
  if (/\b(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["']node:/.test(source)) {
    throw new Error(`${file} imports a Node built-in`);
  }
}

const { metafile } = await build({
  entryPoints: [
    "src/domain/analyze.ts",
    "src/domain/messages.ts",
    "src/domain/assumptions.ts",
    "src/domain/compare.ts",
    "src/domain/rent-vs-buy.ts",
    "src/domain/max-offer.ts",
    "src/domain/history.ts",
    "src/domain/ingest.ts",
    "src/domain/merge.ts",
    "src/domain/describe.ts",
    "src/domain/district-band.ts",
  ],
  bundle: true,
  platform: "neutral",
  outdir: "dist",
  write: false,
  metafile: true,
});

for (const excluded of excludedFiles) {
  if (Object.hasOwn(metafile.inputs, excluded)) {
    throw new Error(`The neutral domain bundle depends on ${excluded}`);
  }
}
