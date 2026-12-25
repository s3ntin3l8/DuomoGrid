// Published tables behind the cost value (Sachwert). Sources:
// https://www.gesetze-im-internet.de/immowertv_2022/ and https://www.gesetze-im-internet.de/bewg/

/** Total useful life of a house in years: ImmoWertV § 12 (5), Anlage 1. */
export const TOTAL_LIFE_YEARS = 80;

/**
 * Remaining life of a modernised building: ImmoWertV § 12 (5), Anlage 2, Table 3.
 * Indexed by modernisation points 0 to 20. `from` is the relative age at which the formula applies.
 */
export const MODERNISATION_TABLE: readonly { a: number; b: number; c: number; from: number }[] = [
  { a: 1.25, b: 2.625, c: 1.525, from: 0.6 },
  { a: 1.25, b: 2.625, c: 1.525, from: 0.6 },
  { a: 1.0767, b: 2.2757, c: 1.3878, from: 0.55 },
  { a: 0.9033, b: 1.9263, c: 1.2505, from: 0.55 },
  { a: 0.73, b: 1.577, c: 1.1133, from: 0.4 },
  { a: 0.6725, b: 1.4578, c: 1.085, from: 0.35 },
  { a: 0.615, b: 1.3385, c: 1.0567, from: 0.3 },
  { a: 0.5575, b: 1.2193, c: 1.0283, from: 0.25 },
  { a: 0.5, b: 1.1, c: 1.0, from: 0.2 },
  { a: 0.466, b: 1.027, c: 0.9906, from: 0.19 },
  { a: 0.432, b: 0.954, c: 0.9811, from: 0.18 },
  { a: 0.398, b: 0.881, c: 0.9717, from: 0.17 },
  { a: 0.364, b: 0.808, c: 0.9622, from: 0.16 },
  { a: 0.33, b: 0.735, c: 0.9528, from: 0.15 },
  { a: 0.304, b: 0.676, c: 0.9506, from: 0.14 },
  { a: 0.278, b: 0.617, c: 0.9485, from: 0.13 },
  { a: 0.252, b: 0.558, c: 0.9463, from: 0.12 },
  { a: 0.226, b: 0.499, c: 0.9442, from: 0.11 },
  { a: 0.2, b: 0.44, c: 0.942, from: 0.1 },
  { a: 0.2, b: 0.44, c: 0.942, from: 0.1 },
  { a: 0.2, b: 0.44, c: 0.942, from: 0.1 },
];

export type HouseKind = "detached" | "end" | "middle";
export type Attic = "converted" | "unconverted" | "flat";
export type Storeys = 1 | 2;

/** One value per standard level 1 to 5. */
type Levels = readonly [number, number, number, number, number];
type KindRows = Record<HouseKind, Levels>;

function rows(detached: Levels, end: Levels, middle: Levels): KindRows {
  return { detached, end, middle };
}

/**
 * Normal construction costs 2010 (NHK 2010), EUR per m² of gross floor area including ancillary
 * costs and VAT: ImmoWertV § 36 (2) with § 12 (5), Anlage 4 (the same figures as BewG § 190,
 * Anlage 24).
 */
export const NHK_2010: Record<"cellar" | "noCellar", Record<Storeys, Record<Attic, KindRows>>> = {
  cellar: {
    1: {
      converted: rows(
        [655, 725, 835, 1005, 1260],
        [615, 685, 785, 945, 1180],
        [575, 640, 735, 885, 1105],
      ),
      unconverted: rows(
        [545, 605, 695, 840, 1050],
        [515, 570, 655, 790, 985],
        [480, 535, 615, 740, 925],
      ),
      flat: rows(
        [705, 785, 900, 1085, 1360],
        [665, 735, 845, 1020, 1275],
        [620, 690, 795, 955, 1195],
      ),
    },
    2: {
      converted: rows(
        [655, 725, 835, 1005, 1260],
        [615, 685, 785, 945, 1180],
        [575, 640, 735, 885, 1105],
      ),
      unconverted: rows(
        [570, 635, 730, 880, 1100],
        [535, 595, 685, 825, 1035],
        [505, 560, 640, 775, 965],
      ),
      flat: rows(
        [665, 740, 850, 1025, 1285],
        [625, 695, 800, 965, 1205],
        [585, 650, 750, 905, 1130],
      ),
    },
  },
  noCellar: {
    1: {
      converted: rows(
        [790, 875, 1005, 1215, 1515],
        [740, 825, 945, 1140, 1425],
        [695, 770, 885, 1065, 1335],
      ),
      unconverted: rows(
        [585, 650, 745, 900, 1125],
        [550, 610, 700, 845, 1055],
        [515, 570, 655, 790, 990],
      ),
      flat: rows(
        [920, 1025, 1180, 1420, 1775],
        [865, 965, 1105, 1335, 1670],
        [810, 900, 1035, 1250, 1560],
      ),
    },
    2: {
      converted: rows(
        [720, 800, 920, 1105, 1385],
        [675, 750, 865, 1040, 1300],
        [635, 705, 810, 975, 1215],
      ),
      unconverted: rows(
        [620, 690, 790, 955, 1190],
        [580, 645, 745, 895, 1120],
        [545, 605, 695, 840, 1050],
      ),
      flat: rows(
        [785, 870, 1000, 1205, 1510],
        [735, 820, 940, 1135, 1415],
        [690, 765, 880, 1060, 1325],
      ),
    },
  },
};

/** Columns of the market factor table: land value in EUR per m². */
export const FACTOR_LAND_EUR_PER_M2: readonly number[] = [30, 60, 120, 180, 250, 350, 500, 1000];

/** Rows of the market factor table: preliminary value in EUR. */
export const FACTOR_PRELIMINARY_EUR: readonly number[] = [
  50_000, 100_000, 150_000, 200_000, 300_000, 400_000, 500_000,
];

/**
 * Fallback market factors (Wertzahlen) for one- and two-family houses: BewG § 191, Anlage 25.
 * One row per preliminary value, one column per land value.
 */
export const MARKET_FACTORS: readonly (readonly number[])[] = [
  [1.4, 1.5, 1.6, 1.7, 1.7, 1.7, 1.8, 1.8],
  [1.2, 1.3, 1.4, 1.4, 1.5, 1.5, 1.6, 1.7],
  [1.0, 1.1, 1.3, 1.3, 1.3, 1.4, 1.5, 1.6],
  [0.9, 1.0, 1.2, 1.2, 1.3, 1.4, 1.5, 1.6],
  [0.9, 1.0, 1.1, 1.1, 1.2, 1.3, 1.4, 1.5],
  [0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5],
  [0.8, 0.9, 1.0, 1.0, 1.1, 1.2, 1.3, 1.4],
];
