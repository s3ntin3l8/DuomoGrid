import { describe, expect, it } from "vitest";
import { buildCensusRents } from "../../scripts/build-census-rents.mjs";

const HEADER_1KM = "GITTER_ID_1km;x_mp_1km;y_mp_1km;durchschnMieteQM;AnzahlWohnungen;werterlaeuternde_Zeichen";
const HEADER_100M = "GITTER_ID_100m;x_mp_100m;y_mp_100m;GEBAEUDEALTER;WOHNUNGSGROESSE;durchschnMieteQM;Werterlaeuternde_Zeichen";

const oneKm = (x: number, rent: string, flats: string, mark = "") => `id;${x};2000500;${rent};${flats};${mark}`;
const small = (x: number, rent: string, mark = "") => `id;${x};2000050;alt_1990_und_frueher;klein_65qm_und_weniger;${rent};${mark}`;
const large = (x: number, rent: string) => `id;${x};2000950;jung_nach_1990;gross_ueber_65qm;${rent};`;

describe("build-census-rents", () => {
  it("filters and aggregates the two files", async () => {
    const table = await buildCensusRents(
      [
        HEADER_1KM,
        oneKm(4000500, "16,65", "4,729"),
        oneKm(4001500, "9,00", "10"),
        oneKm(4002500, "9,00", "9"),
        oneKm(4003500, "9,00", "200", "KLAMMERN"),
      ],
      [
        HEADER_100M,
        // Six cells count, the KLAMMERN one does not: the median of an even number.
        ...["5,00", "6,00", "7,00", "8,10", "9,00", "30,00"].map((rent, i) => small(4000050 + i * 100, rent)),
        small(4000950, "1,00", "KLAMMERN"),
        // Four cells are too few for a class.
        ...["5,00", "6,00", "7,00", "8,00"].map((rent, i) => large(4000050 + i * 100, rent)),
        // A cell that is left out has no classes either.
        small(4002050, "5,00"),
      ],
    );
    expect(table.trim().split("\n").slice(1)).toEqual([
      "4000500;2000500;16.65;4729;7.55;6;;;;;;",
      "4001500;2000500;9;10;;;;;;;;",
    ]);
  });

  it("stops at another file", async () => {
    await expect(buildCensusRents([HEADER_100M], [HEADER_100M])).rejects.toThrow("Expected the header");
  });
});
