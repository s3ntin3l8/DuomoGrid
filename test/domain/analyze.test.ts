import { describe, expect, it } from "vitest";
import { analyze, type AnalysisContext } from "../../src/domain/analyze.js";
import { normalizeAssumptions } from "../../src/domain/assumptions.js";
import { DEFAULT_ASSUMPTIONS, type ListingInput } from "../../src/domain/types.js";

const assumptions = { ...DEFAULT_ASSUMPTIONS };

function listing(partial: Partial<ListingInput> & Pick<ListingInput, "title" | "offer" | "priceEur">): ListingInput {
  return {
    source: "manual",
    sourceUrl: "",
    externalId: null,
    livingAreaM2: null,
    plotAreaM2: null,
    rooms: null,
    city: "",
    district: null,
    postalCode: null,
    state: null,
    street: null,
    latitude: null,
    longitude: null,
    locationPrecision: null,
    propertyType: "apartment",
    yearBuilt: null,
    yearRefurbished: null,
    energyClass: null,
    energyKwh: null,
    energyCert: null,
    heating: null,
    condoFeeEur: null,
    coldRentEur: null,
    warmRentEur: null,
    depositEur: null,
    rentContract: null,
    commissionPercent: null,
    commissionText: null,
    condition: null,
    floor: null,
    features: [],
    snippet: "",
    leasehold: false,
    groundRentEur: null,
    monument: false,
    tenantOccupied: false,
    heatingSystem: null,
    energySource: null,
    parkingSpaces: null,
    parkingType: null,
    parkingPriceEur: null,
    bathrooms: null,
    bedrooms: null,
    availableFrom: null,
    listedAt: null,
    portalPreviousPriceEur: null,
    portalMarketEurPerM2: null,
    portalMarketLowEurPerM2: null,
    portalMarketHighEurPerM2: null,
    description: null,
    details: [],
    images: [],
    ...partial,
  };
}

const darmstadt = listing({
  title: "Old apartment",
  offer: "buy",
  priceEur: 465000,
  livingAreaM2: 92,
  rooms: 4,
  city: "Darmstadt",
  postalCode: "64283",
  state: "HE",
  yearBuilt: 1912,
  yearRefurbished: 2016,
  energyClass: "D",
  energyKwh: 118,
  energyCert: "consumption",
  heating: "Gas",
  condoFeeEur: 285,
  commissionPercent: 3.57,
});

describe("analyze", () => {
  it("stacks Hessian purchase costs and a 20 percent down payment", () => {
    const result = analyze(darmstadt, assumptions);
    expect(result.transferTaxPercent).toBe(6);
    expect(result.transferTaxEur).toBe(27900);
    expect(result.notaryEur).toBe(6975);
    expect(result.registerEur).toBe(2325);
    expect(result.commissionEur).toBe(16601);
    expect(result.extraEur).toBe(53801);
    expect(result.cashToCloseEur).toBe(518801);
    expect(result.equityEur).toBe(93000);
    expect(result.equityCoversCosts).toBe(true);
    expect(result.loanEur).toBe(425801);
    expect(result.monthlyDebt).toBeGreaterThan(1500);
    expect(result.monthlyDebt).toBeLessThan(2500);
    expect(Math.round(result.pricePerLivingM2 ?? 0)).toBe(5054);
  });

  it("treats a zero commission as free and Bavaria as the lower tax", () => {
    const fresh = analyze(listing({ ...darmstadt, title: "New", priceEur: 529000, commissionPercent: 0, yearBuilt: 2024, energyClass: "A" }), assumptions);
    const munich = analyze(listing({ ...darmstadt, title: "Munich", city: "Munich", state: "BY", priceEur: 789000, postalCode: "81241" }), assumptions);
    expect(fresh.commissionEur).toBe(0);
    expect(munich.transferTaxPercent).toBe(3.5);
    expect(fresh.score).not.toBe(munich.score);
  });

  it("does not treat leasehold like freehold and shows gross yield", () => {
    const house = analyze(listing({
      title: "House on a leasehold plot",
      offer: "buy",
      priceEur: 449000,
      livingAreaM2: 138,
      plotAreaM2: 520,
      city: "Pfungstadt",
      state: "HE",
      propertyType: "house",
      yearBuilt: 1974,
      energyClass: "E",
      heating: "Gas",
      commissionPercent: 3.57,
      leasehold: true,
      groundRentEur: 220,
    }), assumptions);
    const pricePart = house.subscores.find((part) => part.key === "price");
    expect(pricePart?.score).toBeLessThanOrEqual(42);
    expect(house.flags.some((flag) => flag.title === "Leasehold")).toBe(true);
    expect(house.monthlyGroundRent).toBe(220);
    const yieldResult = analyze(listing({
      ...darmstadt,
      title: "Let apartment",
      city: "Leipzig",
      state: "SN",
      priceEur: 289000,
      livingAreaM2: 110,
      coldRentEur: 980,
      heating: "Oil",
      tenantOccupied: true,
    }), assumptions);
    expect(yieldResult.grossYield).toBeGreaterThan(3);
    expect(yieldResult.grossYield).toBeLessThan(6);
    expect(yieldResult.flags.some((flag) => flag.title === "Oil or night-storage heating")).toBe(true);
  });

  it("drops financing when the listing is a rental", () => {
    const result = analyze(listing({ ...darmstadt, title: "Rent", offer: "rent", priceEur: 1450, coldRentEur: 1450 }), assumptions);
    expect(result.offer).toBe("rent");
    expect(result.score).toBeNull();
    expect(result.loanEur).toBeNull();
    expect(result.rentPerM2).toBeGreaterThan(10);
  });

  it("warns when equity cannot cover purchase costs", () => {
    const result = analyze(darmstadt, { ...assumptions, equityMode: "eur", equityEur: 10000 });
    expect(result.equityCoversCosts).toBe(false);
    expect(result.flags.some((flag) => flag.title === "Equity does not cover purchase costs")).toBe(true);
  });
});

describe("asking-price flags", () => {
  const buy = listing({
    title: "Landshut apartment",
    offer: "buy",
    priceEur: 280000,
    livingAreaM2: 80,
    plotAreaM2: 200,
    city: "Landshut",
    state: "BY",
    propertyType: "apartment",
  });
  const published = { status: "published" as const, zone: "Untere Altstadt", eurPerM2: 2000, stichtag: "01.01.2026" };
  const band = { name: "Landshut", stateName: "Bayern", year: 2024, band: "3250 und mehr", kind: "apartment" as const };

  it("adds no flag and does not change the score when the land value or the band is missing", () => {
    const plain = analyze(buy, assumptions);
    const cases = [
      analyze(buy, assumptions, { bodenrichtwert: { status: "none" }, districtSaleBand: null }),
      analyze(buy, assumptions, { bodenrichtwert: { status: "unpublished", zone: "Marienplatz", stichtag: "01.01.2026" } }),
      analyze(buy, assumptions, { bodenrichtwert: { status: "published", zone: "Acker", eurPerM2: 0, stichtag: null } }),
      analyze(buy, assumptions, { bodenrichtwert: null }),
      analyze(buy, assumptions, { districtSaleBand: null }),
    ];
    for (const result of cases) {
      expect(result.score).toBe(plain.score);
      expect(result.subscores).toEqual(plain.subscores);
      expect(result.flags.some((flag) => /bodenrichtwert|district sale band/i.test(flag.title))).toBe(false);
    }
  });

  it("never calls an asking price good against a land value taken from an approximate point", () => {
    const approximate = listing({ ...buy, locationPrecision: "approximate" });
    const result = analyze(approximate, assumptions, { bodenrichtwert: published });
    expect(result.flags.some((flag) => flag.severity === "good" && /land value/i.test(flag.title))).toBe(false);
    const named = result.flags.find((flag) => flag.title === "Asking price against the Bodenrichtwert");
    expect(named?.severity).toBe("info");
    expect(named?.detail).toContain("approximate");
    expect(result.score).toBe(analyze(approximate, assumptions).score);
    const exact = analyze(listing({ ...buy, locationPrecision: "exact" }), assumptions, { bodenrichtwert: published });
    expect(exact.flags.find((flag) => flag.title === "Asking price is under the plot's land value")?.severity).toBe("good");
  });

  it("names a published Bodenrichtwert without treating it as the living-area price", () => {
    const plain = analyze(buy, assumptions);
    const withPlot = analyze(buy, assumptions, { bodenrichtwert: published });
    expect(withPlot.score).toBe(plain.score);
    expect(withPlot.subscores).toEqual(plain.subscores);
    const under = withPlot.flags.find((flag) => flag.title === "Asking price is under the plot's land value");
    expect(under?.severity).toBe("good");
    expect(under?.detail).toContain("2.000 EUR/m2 of land");
    expect(under?.detail).toContain("400.000 EUR");
    expect(under?.detail).not.toMatch(/percent/i);
    expect(under?.detail.toLowerCase()).not.toContain("market value");

    const aboveLand = analyze(listing({ ...buy, priceEur: 500000 }), assumptions, { bodenrichtwert: published });
    expect(aboveLand.flags.some((flag) => flag.title === "Asking price against the Bodenrichtwert")).toBe(true);
    expect(aboveLand.score).toBe(analyze(listing({ ...buy, priceEur: 500000 }), assumptions).score);

    const noPlot = listing({ ...buy, plotAreaM2: null });
    const named = analyze(noPlot, assumptions, { bodenrichtwert: { status: "published", zone: "Acker", eurPerM2: 0.4, stichtag: "01.01.2026" } });
    const info = named.flags.find((flag) => flag.title === "Bodenrichtwert is a land value");
    expect(info?.detail).toContain("0,4 EUR/m2 of land");
    expect(info?.detail).toContain("EUR/m2 of living area");
    expect(info?.detail).toContain("not the same unit");
    expect(named.score).toBe(analyze(noPlot, assumptions).score);
  });

  it("compares the asking price with the district sale band of the same kind", () => {
    // With a target the band is not a price reference, so only the flags differ.
    const targeted = { ...assumptions, targetEurPerM2: 3500 };
    const plain = analyze(buy, targeted);
    const inside = analyze(buy, targeted, { districtSaleBand: band });
    const insideFlag = inside.flags.find((flag) => flag.title === "Inside the district sale band");
    expect(insideFlag?.detail).toContain('district sale band for used apartments in Landshut (2024) is "3250 und mehr"');
    expect(insideFlag?.detail.toLowerCase()).not.toContain("market value");
    expect(insideFlag?.detail).not.toContain("Terraced");
    expect(inside.score).toBe(plain.score);
    expect(inside.subscores).toEqual(plain.subscores);

    const below = analyze(buy, targeted, { districtSaleBand: { ...band, band: "4000 bis unter 4500" } });
    expect(below.flags.some((flag) => flag.title === "Below the district sale band" && flag.severity === "good")).toBe(true);
    expect(below.score).toBe(plain.score);

    const above = analyze(buy, targeted, { districtSaleBand: { ...band, band: "bis unter 3000" } });
    expect(above.flags.some((flag) => flag.title === "Above the district sale band" && flag.severity === "warn")).toBe(true);
    expect(above.score).toBe(plain.score);

    const otherKind = analyze(buy, targeted, { districtSaleBand: { ...band, kind: "house", band: "3500 und mehr" } });
    expect(otherKind.flags.some((flag) => flag.title.toLowerCase().includes("district sale band"))).toBe(false);
    expect(otherKind.score).toBe(plain.score);

    const house = listing({ ...buy, title: "House", propertyType: "house", livingAreaM2: 140, priceEur: 350000, plotAreaM2: null });
    const houseFlag = analyze(house, targeted, { districtSaleBand: { ...band, kind: "house", band: "3500 und mehr" } });
    const houseDetail = houseFlag.flags.find((flag) => flag.title === "Below the district sale band")?.detail;
    expect(houseDetail).toContain("detached one- and two-family houses");
    expect(houseDetail).toContain("Terraced and semi-detached houses are not in this figure.");
    expect(houseFlag.score).toBe(analyze(house, targeted).score);
  });

  it("does not flag a rental", () => {
    const rent = listing({ ...buy, title: "Rent", offer: "rent", priceEur: 1450, coldRentEur: 1450 });
    const result = analyze(rent, assumptions, { bodenrichtwert: published, districtSaleBand: band });
    expect(result.score).toBeNull();
    expect(result.verdict).toBe("rent");
    expect(result.flags.some((flag) => /bodenrichtwert|district sale band/i.test(`${flag.title} ${flag.detail}`))).toBe(false);
  });
});

describe("analyze with the added exposé data", () => {
  const home = listing({
    title: "Home",
    offer: "buy",
    priceEur: 465000,
    livingAreaM2: 100,
    city: "Darmstadt",
    state: "HE",
    propertyType: "apartment",
    energyClass: "C",
    energyKwh: 100,
    yearBuilt: 1990,
  });
  const energyScore = (result: ReturnType<typeof analyze>) => result.subscores.find((part) => part.key === "energy")?.score;
  const titles = (result: ReturnType<typeof analyze>) => result.flags.map((flag) => flag.title);

  it("changes nothing for a listing without the new data", () => {
    const plain = analyze(home, assumptions);
    expect(plain.parkingEur).toBeNull();
    expect(plain.transferTaxEur).toBe(27900);
    expect(plain.notaryEur).toBe(6975);
    const empty = analyze(home, assumptions, { findings: [], heatingReplacedYear: null, history: null });
    expect(empty.score).toBe(plain.score);
    expect(empty.subscores).toEqual(plain.subscores);
    expect(empty.flags).toEqual(plain.flags);
  });

  it("charges taxes and fees on the parking sold with the home, and keeps it out of the price and the price per m2", () => {
    const withParking = analyze(listing({ ...home, parkingPriceEur: 10000, parkingSpaces: 2 }), assumptions);
    expect(withParking).toMatchObject({ parkingEur: 20000, parkingUnitEur: 10000, parkingSpaces: 2, parkingSpacesAssumed: false });
    expect(withParking.transferTaxEur).toBe(29100);
    expect(withParking.notaryEur).toBe(7275);
    const plain = analyze(home, assumptions);
    expect(withParking.cashToCloseEur).toBe((plain.cashToCloseEur ?? 0) + 20000 + (withParking.extraEur ?? 0) - (plain.extraEur ?? 0));
    expect(withParking.pricePerLivingM2).toBe(plain.pricePerLivingM2);
    expect(withParking.subscores.find((part) => part.key === "price")).toEqual(plain.subscores.find((part) => part.key === "price"));
    expect(titles(withParking)).toContain("Parking is priced separately");
  });

  it("says the single price is read as per space when there is more than one, and by how much it would differ", () => {
    const flag = analyze(listing({ ...home, parkingPriceEur: 10000, parkingSpaces: 2 }), assumptions).flags.find((item) => item.title === "Parking is priced separately");
    expect(flag?.detail).toContain("read here as the price per space");
    expect(flag?.detail).toContain("10.000 EUR lower");
    const one = analyze(listing({ ...home, parkingPriceEur: 10000, parkingSpaces: 1 }), assumptions).flags.find((item) => item.title === "Parking is priced separately");
    expect(one?.detail).not.toContain("per space");
  });

  it("takes the equity share and the cost load on the price plus parking", () => {
    const withParking = analyze(listing({ ...home, parkingPriceEur: 10000, parkingSpaces: 2 }), assumptions);
    expect(withParking.equityEur).toBe(Math.round((485000 * assumptions.equityPercent) / 100));
    const cost = withParking.subscores.find((part) => part.key === "costs");
    const load = (withParking.extraEur ?? 0) / 485000;
    expect(cost?.note).toContain(`Purchase costs are ${Math.round(load * 1000) / 10} percent of the price plus parking`);
    expect(analyze(home, assumptions).subscores.find((part) => part.key === "costs")?.note).toContain("percent of the price");
    expect(analyze(home, assumptions).subscores.find((part) => part.key === "costs")?.note).not.toContain("parking");
  });

  it("assumes one space when the price is stated without a number, and adds nothing without a price", () => {
    const oneAssumed = analyze(listing({ ...home, parkingPriceEur: 12000 }), assumptions);
    expect(oneAssumed).toMatchObject({ parkingEur: 12000, parkingSpaces: 1, parkingSpacesAssumed: true });
    expect(oneAssumed.flags.find((flag) => flag.title === "Parking is priced separately")?.detail).toContain("One space is assumed");
    const noPrice = analyze(listing({ ...home, parkingSpaces: 2 }), assumptions);
    expect(noPrice.parkingEur).toBeNull();
    expect(noPrice.cashToCloseEur).toBe(analyze(home, assumptions).cashToCloseEur);
    expect(titles(noPrice)).not.toContain("Parking is priced separately");
  });

  it("does not apply parking to a rental", () => {
    const rent = analyze(listing({ ...home, offer: "rent", priceEur: 1450, coldRentEur: 1450, parkingPriceEur: 10000, parkingSpaces: 1 }), assumptions);
    expect(rent.parkingEur).toBeNull();
    expect(rent.score).toBeNull();
  });

  it("takes the heating rate from the energy source, the label only when no source is named, else the middle rate", () => {
    const annual = (partial: Partial<typeof home>) => analyze(listing({ ...home, ...partial }), assumptions).annualHeating;
    expect(annual({ energySource: "Pellets", heating: "Zentralheizung" })).toBe(800);
    expect(annual({ energySource: "Pellets", heating: "Gas-Zentralheizung" })).toBe(800);
    // A fuel that is named but not recognised is unknown. The label does not override it.
    expect(annual({ energySource: "Brennstoffzelle", heating: "Gas" })).toBe(1200);
    expect(annual({ heating: "Gas" })).toBe(1100);
    expect(annual({ energySource: "Biogas" })).toBe(1100);
    // A heat pump burns electricity, so it takes the electricity rate. It used to have a rate of
    // its own, which is not what a heat pump costs.
    expect(annual({ energySource: "Wärmepumpe" })).toBe(3200);
    expect(annual({ energySource: "Erdwärme" })).toBe(3200);
    expect(annual({ heating: "Zentralheizung" })).toBe(1200);
  });

  it("costs the heat at the rate the owner set for that fuel", () => {
    const own = normalizeAssumptions({
      ...assumptions,
      energyRates: { ...assumptions.energyRates, electric: 0.4, gas: 0.2 },
    });
    const annual = (partial: Partial<typeof home>, model = own) =>
      analyze(listing({ ...home, ...partial }), model).annualHeating;
    expect(annual({ energySource: "Wärmepumpe" })).toBe(4000);
    expect(annual({ energySource: "Gas" })).toBe(2000);
    // A fuel whose rate was not touched keeps the shipped one.
    expect(annual({ energySource: "Öl" })).toBe(1000);
    // A home that names no fuel uses the owner's rate for that case, not a hardcoded one.
    const unnamed = normalizeAssumptions({ energyRates: { unknown: 0.2 } });
    expect(annual({ heating: "Zentralheizung" }, unnamed)).toBe(2000);
  });

  it("applies one heating adjustment to the energy subscore, never a stack", () => {
    const base = energyScore(analyze(home, assumptions)) ?? 0;
    const score = (partial: Partial<typeof home>, ctx = {}) => energyScore(analyze(listing({ ...home, ...partial }), assumptions, { nowYear: 2026, ...ctx })) ?? 0;
    expect(score({ energySource: "Öl" })).toBe(base - 12);
    expect(score({ energySource: "Gas" })).toBe(base - 8);
    expect(score({ energySource: "Gas" }, { heatingReplacedYear: 1980 })).toBe(base - 8);
    expect(score({}, { heatingReplacedYear: 1990 })).toBe(base - 8);
    expect(score({}, { heatingReplacedYear: 2001 })).toBe(base);
    expect(score({ energySource: "Wärmepumpe" })).toBe(base + 5);
    expect(score({ energySource: "Fernwärme" })).toBe(base + 5);
    // A stated heat pump or district heat is not made old by a boiler's age.
    expect(score({ energySource: "Wärmepumpe" }, { heatingReplacedYear: 1980 })).toBe(base + 5);
    expect(score({ energySource: "Fernwärme" }, { heatingReplacedYear: 1980 })).toBe(base + 5);
    expect(score({ energySource: "Pellets" })).toBe(base);
  });

  it("decides the fuel once, so the rate, the score and the flags agree", () => {
    const base = energyScore(analyze(home, assumptions)) ?? 0;
    const read = (partial: Partial<typeof home>) => {
      const result = analyze(listing({ ...home, ...partial }), assumptions, { nowYear: 2026 });
      return { rate: result.heatingEuroPerKwh, score: energyScore(result), flags: titles(result) };
    };
    // The source wins over a contradicting label.
    const pellets = read({ energySource: "Pellets", heating: "Gas-Zentralheizung" });
    expect(pellets).toMatchObject({ rate: 0.08, score: base });
    expect(pellets.flags).not.toContain("Fossil heating may need replacing");
    // District heat fed by gas is district heat.
    expect(read({ energySource: "Fernwärme aus Gas" })).toMatchObject({ rate: 0.16, score: base + 5 });
    expect(read({ energySource: "Fernwärme aus Gas" }).flags).not.toContain("Fossil heating may need replacing");
    // Biogas is not fossil, and "boiler" is not oil.
    expect(read({ energySource: "Biogas" })).toMatchObject({ rate: 0.11, score: base });
    expect(read({ energySource: "Biogas" }).flags).not.toContain("Fossil heating may need replacing");
    expect(read({ heating: "Gas-Brennwertkessel (boiler)" }).flags).not.toContain("Oil or night-storage heating");
    // A label alone still counts, exactly as the oil label always did.
    expect(read({ heating: "Gas-Zentralheizung" })).toMatchObject({ rate: 0.11, score: base - 8 });
    // A heat pump burns electricity, so it takes the electricity rate.
    expect(read({ heating: "Wärmepumpe" })).toMatchObject({ rate: 0.32, score: base + 5 });
    expect(read({ heating: "Fernheizung" })).toMatchObject({ rate: 0.16, score: base + 5 });
    expect(read({ heating: "Erdwärme" })).toMatchObject({ rate: 0.32, score: base + 5 });
    expect(read({ heating: "Ölheizung" }).score).toBe(base - 12);
    expect(read({ heating: "Nachtspeicher" }).score).toBe(base - 12);
  });

  it("reads German electric heating as electric, and shows no heating flag on a rental", () => {
    for (const heating of ["Elektroheizung", "Infrarotheizung", "Direktheizung", "Strom"]) {
      expect(analyze(listing({ ...home, heating }), assumptions).heatingEuroPerKwh).toBe(0.32);
    }
    const rentBase = { ...home, offer: "rent" as const, priceEur: 1450, coldRentEur: 1450 };
    for (const heating of ["Ölheizung", "Gas-Zentralheizung", "Nachtspeicher"]) {
      const flags = titles(analyze(listing({ ...rentBase, heating }), assumptions));
      expect(flags).not.toContain("Oil or night-storage heating");
      expect(flags).not.toContain("Fossil heating may need replacing");
    }
    expect(titles(analyze(listing({ ...home, heating: "Ölheizung" }), assumptions))).toContain("Oil or night-storage heating");
  });

  it("names every fee the parking raises", () => {
    const detail = analyze(listing({ ...home, parkingPriceEur: 10000, parkingSpaces: 2 }), assumptions).flags.find((flag) => flag.title === "Parking is priced separately")?.detail;
    expect(detail).toContain("transfer tax, notary, land register and commission");
  });

  it("flags gas as fossil heating once, and leaves oil to its own flag", () => {
    expect(titles(analyze(listing({ ...home, energySource: "Gas" }), assumptions))).toContain("Fossil heating may need replacing");
    const oil = titles(analyze(listing({ ...home, energySource: "Öl" }), assumptions));
    expect(oil).toContain("Oil or night-storage heating");
    expect(oil).not.toContain("Fossil heating may need replacing");
  });

  it("raises flags from the history, the portal estimate and the text, and only the history moves the price subscore", () => {
    const plain = analyze(home, assumptions);
    const history = { firstKnownPriceEur: 500000, totalChangeEur: -35000, totalChangePct: -7, reductions: 2, daysOnMarket: 150, startedBasis: "portal" as const };
    const findings = [
      { key: "special_levy" as const, label: "Special levy mentioned", snippet: "Eine Sonderumlage wurde beschlossen." },
      { key: "leasehold" as const, label: "Leasehold mentioned", snippet: "Erbbaurecht bis 2090." },
    ];
    const flagged = analyze(listing({ ...home, portalMarketEurPerM2: 5500 }), assumptions, { history, findings });
    const price = (result: ReturnType<typeof analyze>) => result.subscores.find((part) => part.key === "price")?.score ?? 0;
    expect(price(flagged)).toBe(price(plain) + 5);
    expect(flagged.subscores.filter((part) => part.key !== "price")).toEqual(plain.subscores.filter((part) => part.key !== "price"));
    expect(titles(flagged)).toEqual(expect.arrayContaining(["Price has been reduced", "Long on the market", "Below the portal's own estimate", "Special levy mentioned", "Leasehold mentioned in the text"]));
    expect(flagged.flags.find((flag) => flag.title === "Price has been reduced")?.severity).toBe("good");
    expect(flagged.flags.find((flag) => flag.title === "Price has been reduced")?.detail).toContain("35.000 EUR");
  });

  it("is quiet when there is little to say: a small cut, days only from the saved date, a close estimate, a negated text", () => {
    const small = analyze(home, assumptions, { history: { firstKnownPriceEur: 470000, totalChangeEur: -5000, totalChangePct: -1.06, reductions: 1, daysOnMarket: 200, startedBasis: "saved" } });
    expect(small.flags.find((flag) => flag.title === "Price has been reduced")?.severity).toBe("info");
    expect(titles(small)).not.toContain("Long on the market");
    const near = analyze(listing({ ...home, portalMarketEurPerM2: 4500 }), assumptions);
    expect(titles(near).some((title) => title.includes("portal's own estimate"))).toBe(false);
    const leased = analyze(listing({ ...home, leasehold: true }), assumptions, { findings: [{ key: "leasehold", label: "Leasehold mentioned", snippet: "Erbbaurecht." }] });
    expect(titles(leased)).not.toContain("Leasehold mentioned in the text");
  });

  it("raises none of the buy flags for a rental", () => {
    const rent = analyze(listing({ ...home, offer: "rent", priceEur: 1450, coldRentEur: 1450, portalMarketEurPerM2: 1 }), assumptions, {
      history: { firstKnownPriceEur: 2000, totalChangeEur: -550, totalChangePct: -27, reductions: 3, daysOnMarket: 300, startedBasis: "portal" },
      findings: [{ key: "special_levy", label: "x", snippet: "Sonderumlage." }],
    });
    expect(rent.score).toBeNull();
    expect(titles(rent).filter((title) => ["Price has been reduced", "Long on the market", "Special levy mentioned"].includes(title))).toEqual([]);
  });
});

describe("price bonus for a cut or a long time on the market", () => {
  const home = listing({ title: "Flat", offer: "buy", priceEur: 465000, livingAreaM2: 92, city: "Darmstadt", state: "HE", energyClass: "C" });
  type Change = { pct?: number; reductions?: number; days?: number; basis?: "portal" | "saved" };
  const history = ({ pct = 0, reductions = pct < 0 ? 1 : 0, days = 10, basis = "portal" }: Change) => ({
    firstKnownPriceEur: 500000,
    totalChangeEur: pct * 5000,
    totalChangePct: pct,
    reductions,
    daysOnMarket: days,
    startedBasis: basis,
  });
  const price = (result: ReturnType<typeof analyze>) => {
    const part = result.subscores.find((item) => item.key === "price");
    if (!part) throw new Error("no price subscore");
    return part;
  };
  const plain = price(analyze(home, assumptions));

  it.each([
    ["a cut of 6 percent", { pct: -6 }, 5, "price cut by 6 percent"],
    ["a cut of exactly 5 percent", { pct: -5 }, 5, "price cut by 5 percent"],
    ["a cut of 6.5 percent", { pct: -6.5 }, 5, "price cut by 6.5 percent"],
    ["a cut of 2 percent", { pct: -2 }, 3, "price cut by 2 percent"],
    ["a cut of exactly 1 percent", { pct: -1 }, 3, "price cut by 1 percent"],
    ["140 days on the portal", { days: 140 }, 3, "online for 140 days"],
    ["120 days on the portal", { days: 120 }, 3, "online for 120 days"],
    ["a large cut and 140 days", { pct: -6, days: 140 }, 5, "price cut by 6 percent"],
    ["a small cut and 140 days", { pct: -2, days: 140 }, 3, "price cut by 2 percent"],
  ])("adds one bonus for %s and names it", (_name, change, points, reason) => {
    const result = price(analyze(home, assumptions, { history: history(change) }));
    expect(result.score).toBe(plain.score + points);
    expect(result.note).toBe(`${plain.note} · ${reason}`);
  });

  it.each([
    ["a cut of 0.5 percent", { pct: -0.5 }],
    ["119 days on the portal", { days: 119 }],
    ["140 days since the first save", { days: 140, basis: "saved" as const }],
    ["a net increase after a cut", { pct: 4, reductions: 1 }],
  ])("adds nothing for %s", (_name, change) => {
    expect(price(analyze(home, assumptions, { history: history(change) }))).toEqual(plain);
  });

  it("stops at 100", () => {
    // 4900 EUR/m2 against a target of 6400 is a subscore of 98.
    const cheap = listing({ ...home, priceEur: 490000, livingAreaM2: 100 });
    const targeted = { ...assumptions, targetEurPerM2: 6400 };
    expect(price(analyze(cheap, targeted)).score).toBe(98);
    expect(price(analyze(cheap, targeted, { history: history({ pct: -6 }) })).score).toBe(100);
  });

  it("leaves a leasehold alone, and a rental without a score", () => {
    const leased = listing({ ...home, leasehold: true });
    const context = { history: history({ pct: -6, days: 140 }) };
    expect(analyze(leased, assumptions, context).subscores).toEqual(analyze(leased, assumptions).subscores);
    const rent = listing({ ...home, offer: "rent", priceEur: 1450, coldRentEur: 1450 });
    expect(analyze(rent, assumptions, context).score).toBeNull();
    expect(price(analyze(rent, assumptions, context))).toEqual(price(analyze(rent, assumptions)));
  });
});

describe("upkeep of a house you own", () => {
  const house = listing({
    title: "House",
    offer: "buy",
    priceEur: 350000,
    livingAreaM2: 140,
    propertyType: "house",
    city: "Darmstadt",
    postalCode: "64283",
    state: "HE",
    yearBuilt: 1990,
    condoFeeEur: null,
    energyClass: "C",
  });
  const context = { nowYear: 2026 };

  it("adds maintenance, property tax and insurance to the monthly total", () => {
    const result = analyze(house, assumptions, context);
    // 10 EUR/m2 x 1.4 (36 years old) x 140 m2 / 12 = 163.3; 450 / 12 = 37.5; 2.5 x 140 / 12 = 29.2
    expect(result.monthlyMaintenance).toBe(163);
    expect(result.monthlyPropertyTax).toBe(38);
    expect(result.monthlyInsurance).toBe(29);
    expect(result.monthlyTotal).toBe((result.monthlyDebt ?? 0) + (result.monthlyHeating ?? 0) + 163 + 38 + 29);
  });

  it("scales maintenance with the age of the building and uses the newer of build and refurbishment year", () => {
    const monthly = (partial: Partial<ListingInput>) => analyze({ ...house, ...partial }, assumptions, context).monthlyMaintenance;
    expect(monthly({ yearBuilt: 2022 })).toBe(58); // 0.5
    expect(monthly({ yearBuilt: 2010 })).toBe(117); // 1.0
    expect(monthly({ yearBuilt: 1980 })).toBe(163); // 1.4
    expect(monthly({ yearBuilt: 1900 })).toBe(210); // 1.8
    expect(monthly({ yearBuilt: 1900, yearRefurbished: 2020 })).toBe(58);
    expect(monthly({ yearBuilt: null })).toBe(117); // unknown age is the middle band
  });

  it("keeps the total partial and the cost null when the living area is unknown", () => {
    const result = analyze({ ...house, livingAreaM2: null }, assumptions, context);
    expect(result.monthlyMaintenance).toBeNull();
    expect(result.monthlyInsurance).toBeNull();
    expect(result.monthlyPropertyTax).toBe(38);
    expect(result.monthlyTotal).toBeNull();
    expect(result.monthlyPartial).toBe((result.monthlyDebt ?? 0) + 38);
  });

  it("has no partial monthly amount when no cost is known, rather than 0", () => {
    const result = analyze(listing({ title: "Home", offer: "buy", priceEur: null, propertyType: "other" }), assumptions, context);
    expect(result.monthlyPartial).toBeNull();
    expect(result.monthlyTotal).toBeNull();
  });

  it("applies upkeep and insurance to a multi-family house but not to an apartment, a plot or a rental", () => {
    const multi = analyze({ ...house, propertyType: "multi" }, assumptions, context);
    expect(multi.monthlyMaintenance).toBe(163);
    expect(multi.monthlyCondoFee).toBe(0);
    expect(multi.monthlyTotal).toBe((multi.monthlyDebt ?? 0) + (multi.monthlyHeating ?? 0) + 163 + 38 + 29);
    const apartment = analyze({ ...house, propertyType: "apartment", condoFeeEur: 300 }, assumptions, context);
    expect([apartment.monthlyMaintenance, apartment.monthlyInsurance]).toEqual([null, null]);
    expect(apartment.monthlyTotal).toBe((apartment.monthlyDebt ?? 0) + (apartment.monthlyHeating ?? 0) + 300 + 21);
    const land = analyze({ ...house, propertyType: "land" }, assumptions, context);
    expect(land.monthlyMaintenance).toBeNull();
    const rent = analyze({ ...house, offer: "rent", priceEur: 1800 }, assumptions, context);
    expect([rent.monthlyMaintenance, rent.monthlyPropertyTax, rent.monthlyInsurance]).toEqual([null, null, null]);
  });

  it("does not add upkeep and insurance on top of a stated Hausgeld, but still adds property tax", () => {
    const without = analyze(house, assumptions, context);
    for (const propertyType of ["house", "multi"] as const) {
      const wohnung = analyze({ ...house, propertyType, condoFeeEur: 250 }, assumptions, context);
      expect(wohnung.monthlyCondoFee).toBe(250);
      expect(wohnung.monthlyMaintenance).toBeNull();
      expect(wohnung.monthlyInsurance).toBeNull();
      expect(wohnung.monthlyPropertyTax).toBe(38);
      expect(wohnung.monthlyTotal).toBe((wohnung.monthlyDebt ?? 0) + (wohnung.monthlyHeating ?? 0) + 250 + 38);
      // Against the same house with no Hausgeld: it swaps 163 + 29 for the stated 250.
      expect((wohnung.monthlyTotal ?? 0) - (without.monthlyTotal ?? 0)).toBe(250 - 163 - 29);
    }
    // The Hausgeld still counts when the living area is unknown. Heating needs the area, so the total stays open.
    const noArea = analyze({ ...house, livingAreaM2: null, condoFeeEur: 250 }, assumptions, context);
    expect(noArea.monthlyTotal).toBeNull(); // heating needs the area
    expect(noArea.monthlyPartial).toBe((noArea.monthlyDebt ?? 0) + 250 + 38);
  });

  it("adds the flat's own property tax on top of the Hausgeld of a bought apartment", () => {
    const flat = { ...house, propertyType: "apartment" as const, condoFeeEur: 300 };
    const result = analyze(flat, assumptions, context);
    // 250 / 12 = 20.8
    expect(result.monthlyPropertyTax).toBe(21);
    expect(result.monthlyRunning).toBe(321);
    expect(result.monthlyTotal).toBe((result.monthlyDebt ?? 0) + (result.monthlyHeating ?? 0) + 321);
    expect(analyze(flat, { ...assumptions, apartmentPropertyTaxEurYear: 600 }, context).monthlyPropertyTax).toBe(50);
    expect(analyze({ ...flat, offer: "rent", priceEur: 1200 }, assumptions, context).monthlyPropertyTax).toBeNull();
    expect(analyze({ ...flat, propertyType: "other" }, assumptions, context).monthlyPropertyTax).toBeNull();
    expect(analyze({ ...flat, propertyType: "land" }, assumptions, context).monthlyPropertyTax).toBeNull();
    // The house figure is not the flat's, and the other way round.
    expect(analyze(house, { ...assumptions, apartmentPropertyTaxEurYear: 9000 }, context).monthlyPropertyTax).toBe(38);
  });

  it("follows the assumptions", () => {
    const result = analyze(house, { ...assumptions, maintenanceEurPerM2Year: 0, propertyTaxEurYear: 0, insuranceEurPerM2Year: 0 }, context);
    expect([result.monthlyMaintenance, result.monthlyPropertyTax, result.monthlyInsurance]).toEqual([0, 0, 0]);
  });
});

describe("fixed-rate period", () => {
  const buy = listing({ title: "Flat", offer: "buy", priceEur: 300000, livingAreaM2: 80, rooms: 3, city: "Darmstadt", postalCode: "64283", state: "HE", yearBuilt: 2000, condoFeeEur: 300 });

  it("reports the debt left after the period and the payment at the current rate plus one and two points", () => {
    const result = analyze(buy, assumptions);
    const loan = result.loanEur ?? 0;
    expect(loan).toBeGreaterThan(0);
    let balance = loan;
    const rate = assumptions.interestPercent / 100 / 12;
    const payment = result.monthlyDebt ?? 0;
    for (let month = 0; month < 120; month += 1) balance = balance * (1 + rate) - payment;
    expect(result.fixedYears).toBe(10);
    // The balance follows the same rounded payment the desk shows as the loan, so the walk agrees to the euro.
    expect(Math.abs((result.remainingDebtEur ?? 0) - balance)).toBeLessThan(1);
    const owed = result.remainingDebtEur ?? 0;
    const again = (extra: number) => {
      const r = (assumptions.interestPercent + extra) / 100 / 12;
      const n = 240;
      return (owed * r * (1 + r) ** n) / ((1 + r) ** n - 1);
    };
    expect(result.refinanceMonthlyPlus1Eur).toBe(Math.round(again(1)));
    expect(result.refinanceMonthlyPlus2Eur).toBe(Math.round(again(2)));
    expect(result.refinanceMonthlyPlus2Eur ?? 0).toBeGreaterThan(result.refinanceMonthlyPlus1Eur ?? 0);
  });

  it("follows the assumed period", () => {
    const short = analyze(buy, { ...assumptions, fixedYears: 5 });
    const long = analyze(buy, { ...assumptions, fixedYears: 20 });
    expect(short.fixedYears).toBe(5);
    expect(short.remainingDebtEur ?? 0).toBeGreaterThan(long.remainingDebtEur ?? 0);
  });

  it("is zero debt and no refinancing when the period covers the whole term, and never reports a period longer than the term", () => {
    for (const fixedYears of [30, 40]) {
      const result = analyze(buy, { ...assumptions, fixedYears });
      expect(result.fixedYears).toBe(30);
      expect(result.remainingDebtEur).toBe(0);
      expect(result.refinanceMonthlyPlus1Eur).toBeNull();
      expect(result.refinanceMonthlyPlus2Eur).toBeNull();
    }
  });

  it("is null without a loan, without a known state, and for a rental", () => {
    const empty = (result: ReturnType<typeof analyze>) => [result.fixedYears, result.remainingDebtEur, result.refinanceMonthlyPlus1Eur, result.refinanceMonthlyPlus2Eur];
    expect(empty(analyze(buy, { ...assumptions, equityMode: "percent", equityPercent: 150 }))).toEqual([null, null, null, null]);
    expect(empty(analyze({ ...buy, state: null, postalCode: null }, assumptions))).toEqual([null, null, null, null]);
    expect(empty(analyze({ ...buy, offer: "rent", priceEur: 1200 }, assumptions))).toEqual([null, null, null, null]);
  });
});

describe("what owning costs apart from the loan and the heating", () => {
  const base = listing({ title: "Home", offer: "buy", priceEur: 350000, livingAreaM2: 140, propertyType: "house", city: "Darmstadt", postalCode: "64283", state: "HE", yearBuilt: 1990, energyClass: "C" });
  const context = { nowYear: 2026 };

  it("is the upkeep, property tax and insurance of a house, and leaves out the loan and the heating", () => {
    const result = analyze(base, assumptions, context);
    expect(result.monthlyRunning).toBe(163 + 38 + 29);
    expect(result.monthlyTotal).toBe((result.monthlyDebt ?? 0) + (result.monthlyHeating ?? 0) + 230);
  });

  it("is the Hausgeld of a flat, plus the ground rent of a leasehold, plus property tax", () => {
    expect(analyze({ ...base, propertyType: "apartment", condoFeeEur: 300 }, assumptions, context).monthlyRunning).toBe(300 + 21);
    expect(analyze({ ...base, propertyType: "apartment", condoFeeEur: 300, leasehold: true, groundRentEur: 90 }, assumptions, context).monthlyRunning).toBe(390 + 21);
    expect(analyze({ ...base, condoFeeEur: 250 }, assumptions, context).monthlyRunning).toBe(250 + 38);
  });

  it("is null when a part is unknown, and for a rental", () => {
    expect(analyze({ ...base, propertyType: "apartment", condoFeeEur: null }, assumptions, context).monthlyRunning).toBeNull();
    expect(analyze({ ...base, livingAreaM2: null }, assumptions, context).monthlyRunning).toBeNull();
    // A leasehold without a stated ground rent counts as 0 in the monthly total, but must not hide a cost here.
    const unknownRent = analyze({ ...base, propertyType: "apartment", condoFeeEur: 300, leasehold: true, groundRentEur: null }, assumptions, context);
    expect(unknownRent.monthlyRunning).toBeNull();
    expect(unknownRent.monthlyTotal).not.toBeNull();
    expect(analyze({ ...base, offer: "rent", priceEur: 1500 }, assumptions, context).monthlyRunning).toBeNull();
  });
});

describe("monthly result of a multi-family house after rent", () => {
  const multi = listing({
    title: "Multi-family house",
    offer: "buy",
    priceEur: 350000,
    livingAreaM2: 140,
    propertyType: "multi",
    city: "Darmstadt",
    postalCode: "64283",
    state: "HE",
    yearBuilt: 1990,
    energyClass: "C",
  });
  const context = { nowYear: 2026 };
  const run = (partial: Partial<ListingInput> = {}) => analyze({ ...multi, ...partial }, assumptions, context);
  const titles = (result: ReturnType<typeof run>) => result.flags.map((flag) => flag.title);
  // The total, score and flags below are what `analyze` returned before the rent result existed.
  const unchanged = (result: ReturnType<typeof run>) => [result.monthlyTotal, result.score, titles(result)];

  const EXPECTED = {
    apartment: [null, 80, ["Condo fee missing", "Commission assumed", "Below the city guide price"]],
    house: [1810, 63, ["Commission assumed"]],
    plot: [null, null, ["Commission assumed"]],
    rental: [null, null, ["Rental listing"]],
  };

  it("takes the loan and every cost but heating from the cold rent", () => {
    const result = run({ coldRentEur: 4000 });
    expect([result.monthlyDebt, result.monthlyHeating, result.monthlyCondoFee, result.monthlyMaintenance, result.monthlyPropertyTax, result.monthlyInsurance]).toEqual([1457, 123, 0, 163, 38, 29]);
    expect(result.monthlyRentEur).toBe(4000);
    expect(result.monthlyAfterRentEur).toBe(4000 - 1457 - 163 - 38 - 29);
    expect(result.monthlyAfterRentEur).toBe(2313);
    expect(unchanged(result)).toEqual([1810, 63, ["Commission assumed"]]);
  });

  it("is negative when the rents do not cover the costs, and rounds the rent", () => {
    const result = run({ coldRentEur: 1200.4 });
    expect([result.monthlyRentEur, result.monthlyAfterRentEur]).toEqual([1200, -487]);
    expect(unchanged(result)).toEqual([1810, 63, ["Commission assumed"]]);
  });

  it("counts a stated Hausgeld and ground rent", () => {
    const result = run({ coldRentEur: 4000, condoFeeEur: 250, leasehold: true, groundRentEur: 100 });
    expect(result.monthlyAfterRentEur).toBe(4000 - 1457 - 250 - 100 - 38);
  });

  it.each([null, 0])("has neither figure with a cold rent of %s", (coldRentEur) => {
    const result = run({ coldRentEur });
    expect([result.monthlyRentEur, result.monthlyAfterRentEur]).toEqual([null, null]);
    expect(unchanged(result)).toEqual([1810, 63, ["Commission assumed"]]);
  });

  it("has no result without a loan figure", () => {
    const result = run({ coldRentEur: 4000, state: null, postalCode: null });
    expect(result.monthlyDebt).toBeNull();
    expect([result.monthlyRentEur, result.monthlyAfterRentEur]).toEqual([4000, null]);
    expect(unchanged(result)).toEqual([null, 61, ["Commission assumed"]]);
  });

  it("has no result when a running cost is unknown", () => {
    expect(run({ coldRentEur: 4000, livingAreaM2: null }).monthlyAfterRentEur).toBeNull();
    expect(run({ coldRentEur: 4000, leasehold: true, groundRentEur: null }).monthlyAfterRentEur).toBeNull();
  });

  it("still has a result when only the heating is unknown", () => {
    const result = run({ coldRentEur: 4000, energyClass: null });
    expect(result.monthlyHeating).toBeNull();
    expect(result.monthlyAfterRentEur).toBe(2313);
    expect(unchanged(result)).toEqual([null, 53, ["Energy certificate missing", "Commission assumed"]]);
  });

  it.each([
    ["apartment", { propertyType: "apartment" }],
    ["house", { propertyType: "house" }],
    ["plot", { propertyType: "land" }],
    ["rental", { offer: "rent", priceEur: 1800 }],
  ] as const)("has neither figure for this case: %s", (name, partial) => {
    const result = run({ ...partial, coldRentEur: 4000 });
    expect([result.monthlyRentEur, result.monthlyAfterRentEur]).toEqual([null, null]);
    expect(unchanged(result)).toEqual(EXPECTED[name]);
  });
});

describe("own share of a multi-family house against the budget", () => {
  const multi = listing({
    title: "Multi-family house", offer: "buy", priceEur: 350000, livingAreaM2: 140, propertyType: "multi",
    city: "Darmstadt", postalCode: "64283", state: "HE", yearBuilt: 1990, energyClass: "C",
  });
  const limited = { ...assumptions, monthlyBudgetEur: 1000 };
  const run = (partial: Partial<ListingInput> = {}, market: AnalysisContext = {}) => analyze({ ...multi, ...partial }, limited, { nowYear: 2026, ...market });
  const budget = (result: ReturnType<typeof run>) => result.subscores.find((part) => part.key === "budget");
  const overBudget = (result: ReturnType<typeof run>) => result.flags.find((flag) => flag.code === "over_budget");

  it("is 0 when the rents cover the costs, so the building is inside the budget", () => {
    const result = run({ coldRentEur: 4000 });
    expect(result.monthlyTotal).toBeGreaterThan(1000);
    expect(result.monthlyOwnShareEur).toBe(0);
    expect(overBudget(result)).toBeUndefined();
    expect(budget(result)?.score).toBe(100);
  });

  it("is the difference when the rents fall short, and the flag says it is the share", () => {
    const result = run({ coldRentEur: 500 });
    expect(result.monthlyOwnShareEur).toBe(1457 + 163 + 38 + 29 - 500);
    expect(budget(result)?.noteCode).toBe("budget_over");
    expect(budget(result)?.noteParams).toEqual({ percent: Math.round((1187 / 1000 - 1) * 100) });
    expect(overBudget(result)?.detail).toContain("your own share");
  });

  it("is the whole cost but heating when every unit is vacant", () => {
    const result = run({ coldRentEur: 0 }, { coldRentFromUnits: true });
    expect(result.monthlyOwnShareEur).toBe(1457 + 163 + 38 + 29);
    expect(overBudget(result)).toBeDefined();
  });

  it("is unknown without a rent, and the whole cost is checked as before", () => {
    const result = run({ coldRentEur: null });
    expect([result.monthlyOwnShareEur, result.netYield]).toEqual([null, null]);
    expect(overBudget(result)?.detail).toContain("Loan, condo fee");
    expect(budget(result)?.noteParams).toEqual({ percent: Math.round((1810 / 1000 - 1) * 100) });
  });

  it("leaves a house alone", () => {
    const result = run({ propertyType: "house", coldRentEur: 4000 });
    expect([result.monthlyOwnShareEur, result.netYield]).toEqual([null, null]);
    expect(overBudget(result)).toBeDefined();
  });

  it("works out a net yield on the cash to close, below the gross yield", () => {
    const result = run({ coldRentEur: 2000 });
    expect(result.netYield).toBeCloseTo((((2000 - 230) * 12) / result.cashToCloseEur!) * 100, 10);
    expect(result.netYield).toBeLessThan(result.grossYield!);
    expect(run({ coldRentEur: 2000, livingAreaM2: null }).netYield).toBeNull();
  });
});

describe("district sale band as the price reference", () => {
  const house = listing({ title: "House", offer: "buy", priceEur: 440000, livingAreaM2: 160, city: "Nirgendwo", state: "BY", propertyType: "house" });
  const band = (text: string) => ({ name: "Landshut, Ldkr.", stateName: "Bayern", year: 2024, band: text, kind: "house" as const });
  const price = (perM2: number, text: string) => {
    const result = analyze({ ...house, priceEur: perM2 * 160 }, assumptions, { districtSaleBand: band(text) });
    return result.subscores.find((part) => part.key === "price");
  };
  const source = "2024 district sale band for Landshut, Ldkr.";

  it.each([
    ["2750 bis unter 3250", 2062.5, 100, "Below"],
    ["2750 bis unter 3250", 2406.25, 84, "Below"],
    ["2750 bis unter 3250", 2750, 68, "Inside"],
    ["2750 bis unter 3250", 3000, 68, "Inside"],
    ["2750 bis unter 3250", 3250, 68, "Above"],
    ["2750 bis unter 3250", 4062.5, 40, "Above"],
    ["3500 und mehr", 2625, 100, "Below"],
    ["3500 und mehr", 3500, 58, "Inside"],
    ["3500 und mehr", 9000, 58, "Inside"],
    ["bis unter 1500", 1000, 68, "Inside"],
    ["bis unter 1500", 1875, 40, "Above"],
  ])("scores %s at %s EUR/m2 as %s", (text, perM2, score, position) => {
    const part = price(perM2, text);
    expect(part?.score).toBe(score);
    const openEnd = text.endsWith("und mehr") ? ", which has no upper end" : "";
    expect(part?.note).toBe(`${position} the ${source} (${text} EUR/m2)${openEnd}`);
  });

  it.each(["2750 bis unter 3250", "3500 und mehr", "bis unter 1500"])("never raises the price score as the price rises (%s)", (text) => {
    let last = 100;
    for (let perM2 = 500; perM2 <= 8000; perM2 += 6.25) {
      const score = price(perM2, text)?.score ?? Number.NaN;
      expect(score).toBeLessThanOrEqual(last);
      last = score;
    }
  });

  it("comes after the target and the city guide price", () => {
    const targeted = { ...assumptions, targetEurPerM2: 3000 };
    const guided = listing({ ...house, propertyType: "apartment", city: "Darmstadt" });
    const apartmentBand = { ...band("2750 bis unter 3250"), kind: "apartment" as const };
    for (const [subject, model, market] of [
      [house, targeted, band("2750 bis unter 3250")],
      [guided, assumptions, apartmentBand],
    ] as const) {
      const without = analyze(subject, model);
      const withBand = analyze(subject, model, { districtSaleBand: market });
      expect(withBand.score).toBe(without.score);
      expect(withBand.subscores).toEqual(without.subscores);
    }
  });

  it("leaves a listing without a band at the neutral price score", () => {
    const part = analyze(house, assumptions).subscores.find((item) => item.key === "price");
    expect(part?.score).toBe(58);
    expect(part?.note).toBe("No target and no city guide price");
  });

  it("stays out of a leasehold, a rental, a plot, a multi, another kind and an unreadable band", () => {
    const market = { districtSaleBand: band("2750 bis unter 3250") };
    const leasehold = analyze({ ...house, priceEur: 100000, leasehold: true }, assumptions, market);
    expect(leasehold.subscores.find((part) => part.key === "price")?.score).toBeLessThanOrEqual(42);
    const cases = [
      { ...house, leasehold: true },
      { ...house, offer: "rent" as const, priceEur: 1500 },
      { ...house, propertyType: "land" as const, plotAreaM2: 500 },
      { ...house, propertyType: "multi" as const },
      { ...house, propertyType: "apartment" as const },
    ];
    for (const subject of cases) {
      const without = analyze(subject, assumptions);
      const withBand = analyze(subject, assumptions, market);
      expect(withBand.score).toBe(without.score);
      expect(withBand.subscores).toEqual(without.subscores);
    }
    const unreadable = analyze(house, assumptions, { districtSaleBand: band("NA") });
    expect(unreadable.subscores).toEqual(analyze(house, assumptions).subscores);
  });
});

describe("score cap over the monthly budget", () => {
  // Scores 70 without a budget.
  const home = listing({ title: "Flat", offer: "buy", priceEur: 300000, livingAreaM2: 100, city: "Darmstadt", state: "HE", energyClass: "E", condoFeeEur: 300 });
  const free = analyze(home, assumptions);
  const total = free.monthlyTotal!;
  const withBudget = (monthlyBudgetEur: number) => analyze(home, { ...assumptions, monthlyBudgetEur });
  const flagged = (result: ReturnType<typeof analyze>) => result.flags.some((flag) => flag.code === "over_budget");

  it("holds a home over the budget at 64 and mixed, and leaves the parts as they are", () => {
    const result = withBudget(total - 1);
    const budget = result.subscores.find((part) => part.key === "budget")!;
    const uncapped = Math.round(result.subscores.reduce((sum, part) => sum + part.score * part.weight, 0));
    expect([free.score, uncapped]).toEqual([70, 70]);
    expect(budget.applicable).toBe(true);
    expect([result.score, result.verdict, result.scoreCappedByBudget, flagged(result)]).toEqual([64, "mixed", true, true]);
  });

  it("does not cap a home exactly at the budget, or without one", () => {
    const at = withBudget(total);
    expect(at.score).toBeGreaterThanOrEqual(65);
    expect([at.scoreCappedByBudget, flagged(at)]).toEqual([false, false]);
    expect([free.scoreCappedByBudget, flagged(free)]).toEqual([false, false]);
  });

  it("does not claim a cap for a score that is below it anyway", () => {
    const result = withBudget(total - 1);
    const low = analyze(listing({ ...home, priceEur: 900000, energyClass: "H" }), { ...assumptions, monthlyBudgetEur: 100 });
    expect(result.scoreCappedByBudget).toBe(true);
    expect(low.score).toBeLessThan(64);
    expect([low.scoreCappedByBudget, flagged(low)]).toEqual([false, true]);
  });

  it("leaves a rental and a plot unscored", () => {
    const tight = { ...assumptions, monthlyBudgetEur: 1 };
    for (const other of [listing({ ...home, offer: "rent", priceEur: 1200 }), listing({ ...home, propertyType: "land", plotAreaM2: 500 })]) {
      const result = analyze(other, tight);
      expect([result.score, result.scoreCappedByBudget]).toEqual([null, false]);
    }
  });
});

describe("heating inside the condo fee", () => {
  const flat = listing({ ...darmstadt, condoFeeEur: 320 });
  const plain = analyze(flat, assumptions);

  it("leaves the heating estimate out of the total, and keeps the estimate and the energy score", () => {
    const included = analyze(flat, assumptions, { heatingInCondoFee: true });
    expect(included.heatingCountedInCondoFee).toBe(true);
    expect(included.monthlyHeating).toBe(plain.monthlyHeating);
    expect(included.annualHeating).toBe(plain.annualHeating);
    expect(included.monthlyHeating).toBeGreaterThan(0);
    expect(included.monthlyTotal).toBe(plain.monthlyTotal! - plain.monthlyHeating!);
    expect(included.monthlyTotal).toBe(included.monthlyDebt! + included.monthlyCondoFee! + included.monthlyPropertyTax!);
    const energy = (result: typeof plain) => result.subscores.find((part) => part.key === "energy")!.score;
    expect(energy(included)).toBe(energy(plain));
  });

  it("changes nothing when it is false or not known", () => {
    for (const heatingInCondoFee of [false, null]) {
      expect(analyze(flat, assumptions, { heatingInCondoFee })).toEqual(plain);
    }
    expect(plain.heatingCountedInCondoFee).toBe(false);
  });

  it("is ignored without a condo fee", () => {
    const house = listing({ ...darmstadt, propertyType: "house", condoFeeEur: null });
    expect(analyze(house, assumptions, { heatingInCondoFee: true })).toEqual(analyze(house, assumptions));
  });

  it("completes a total whose only unknown was the heating", () => {
    const unknown = listing({ ...flat, energyClass: null, energyKwh: null });
    expect(analyze(unknown, assumptions).monthlyTotal).toBeNull();
    expect(analyze(unknown, assumptions, { heatingInCondoFee: true }).monthlyTotal).not.toBeNull();
  });
});

describe("analyze target price by property type", () => {
  const buy = (propertyType: ListingInput["propertyType"], city = "München") =>
    listing({ title: "Home", offer: "buy", priceEur: 500000, livingAreaM2: 100, city, propertyType });
  const byType = (house: number | null, general: number | null = null) => ({
    ...assumptions,
    targetEurPerM2: general,
    targetEurPerM2ByType: { apartment: null, house, multi: null },
  });
  const price = (input: ListingInput, used: typeof assumptions, market = {}) =>
    analyze(input, used, market).subscores.find((part) => part.key === "price");

  it("lets the house target win over the general one for a house only", () => {
    const used = byType(5000, 3000);
    expect(price(buy("house"), used)?.note).toBe("Against your target for houses of 5000 EUR/m2");
    expect(price(buy("house"), used)?.score).toBe(price(buy("house"), byType(null, 5000))?.score);
    for (const type of ["apartment", "multi", "other"] as const) {
      expect(price(buy(type), used)?.note).toBe("Against your target of 3000 EUR/m2");
      expect(price(buy(type), used)).toEqual(price(buy(type), byType(null, 3000)));
    }
  });

  it("falls back to the general target, then the city guide, then the district band", () => {
    const band = { name: "Landshut", stateName: "Bayern", year: 2024, band: "3250 und mehr", kind: "apartment" as const, group: "apartment" as const };
    expect(price(buy("house"), byType(null, 3000))?.note).toBe("Against your target of 3000 EUR/m2");
    expect(price(buy("apartment"), byType(5000))?.noteCode).toBe("price_guide");
    expect(price(buy("apartment", "Nirgendwo"), byType(5000), { districtSaleBand: band })?.noteCode).toBe("price_district_band");
    expect(price(buy("house"), byType(null))?.noteCode).toBe("price_none");
  });

  it("never reads a target of its own for a plot or another type", () => {
    const all = { ...assumptions, targetEurPerM2ByType: { apartment: 5000, house: 5000, multi: 5000 } };
    for (const type of ["land", "other"] as const) expect(price(buy(type), all)).toEqual(price(buy(type), assumptions));
  });
});

describe("flood zone and heritage flags", () => {
  const codes = (result: ReturnType<typeof analyze>) =>
    result.flags.filter((flag) => ["flood_zone", "heritage_protected", "listed_building"].includes(flag.code ?? "")).map((flag) => `${flag.code}:${flag.severity}`);
  const rental = listing({ title: "Rental", offer: "rent", priceEur: 900, livingAreaM2: 60 });

  it("warns a purchase about a flood zone and keeps every score", () => {
    const plain = analyze(darmstadt, assumptions);
    const flagged = analyze(darmstadt, assumptions, { flood: "medium", heritage: ["building"] });
    expect(codes(flagged)).toEqual(["flood_zone:warn", "heritage_protected:warn"]);
    expect(flagged.flags.find((flag) => flag.code === "flood_zone")?.params).toEqual({ likelihood: "medium" });
    expect([flagged.score, flagged.subscores, flagged.verdict]).toEqual([plain.score, plain.subscores, plain.verdict]);
  });

  it("only notes a flood zone on a rental and says nothing about heritage", () => {
    const flagged = analyze(rental, assumptions, { flood: "high", heritage: ["building"] });
    expect(codes(flagged)).toEqual(["flood_zone:info"]);
  });

  it.each([[["group"]], [["site"]], [["group", "site"]]] as const)("only notes %j", (heritage) => {
    expect(codes(analyze(darmstadt, assumptions, { heritage: [...heritage] }))).toEqual(["heritage_protected:info"]);
  });

  it("never shows two heritage flags", () => {
    const monument = { ...darmstadt, monument: true };
    expect(codes(analyze(monument, assumptions, { heritage: ["building", "group"] }))).toEqual(["heritage_protected:warn"]);
    expect(codes(analyze(monument, assumptions, { heritage: ["group"] }))).toEqual(["listed_building:warn"]);
    expect(codes(analyze(monument, assumptions))).toEqual(["listed_building:warn"]);
  });

  it.each([[{}], [{ flood: null, heritage: [] }]] as const)("flags nothing for %j", (context) => {
    expect(codes(analyze(darmstadt, assumptions, { ...context, heritage: [] }))).toEqual([]);
  });
});

describe("income share and reserve", () => {
  const home = darmstadt;
  const rental = listing({ title: "Rental", offer: "rent", priceEur: 800, coldRentEur: 800, warmRentEur: 1000, livingAreaM2: 60 });
  const run = (input: ListingInput, money: { netIncomeEurMonth?: number; savingsEur?: number }) => analyze(input, { ...assumptions, ...money });
  const codes = (input: ListingInput, money: Parameters<typeof run>[1]) => run(input, money).flags.map((flag) => flag.code);

  it("computes the share of the monthly cost and what is left of the savings", () => {
    const result = run(home, { netIncomeEurMonth: 6000, savingsEur: 150000 });
    expect(result.monthlyTotal).not.toBeNull();
    expect(result.incomeSharePercent).toBeCloseTo((result.monthlyTotal! / 6000) * 100);
    expect(result.reserveAfterPurchaseEur).toBe(150000 - (result.cashToCloseEur! - result.loanEur!));
    expect(run(rental, { netIncomeEurMonth: 4000 }).incomeSharePercent).toBe(25);
    expect(run(rental, { savingsEur: 1000 }).reserveAfterPurchaseEur).toBeNull();
  });

  it("is null without the inputs", () => {
    const none = run(home, {});
    expect([none.incomeSharePercent, none.reserveAfterPurchaseEur]).toEqual([null, null]);
    // A partial monthly cost, a missing warm rent and an unknown cash to close are not figures.
    expect(run(listing({ ...home, condoFeeEur: null }), { netIncomeEurMonth: 6000 }).incomeSharePercent).toBeNull();
    expect(run(listing({ ...rental, warmRentEur: null }), { netIncomeEurMonth: 4000 }).incomeSharePercent).toBeNull();
    expect(run(listing({ ...home, state: null, postalCode: null }), { savingsEur: 1000 }).reserveAfterPurchaseEur).toBeNull();
  });

  it("flags a share above 40 percent and a reserve below 0", () => {
    expect(codes(rental, { netIncomeEurMonth: 2500 })).not.toContain("income_share_high");
    expect(run(rental, { netIncomeEurMonth: 2499 }).flags.find((flag) => flag.code === "income_share_high")?.severity).toBe("warn");
    const equity = run(home, {}).equityEur!;
    expect(codes(home, { savingsEur: equity })).not.toContain("reserve_negative");
    const short = run(home, { savingsEur: equity - 1 });
    expect(short.reserveAfterPurchaseEur).toBe(-1);
    expect(short.flags.find((flag) => flag.code === "reserve_negative")?.severity).toBe("bad");
  });

  it("changes no subscore and no score", () => {
    const before = run(home, {});
    const after = run(home, { netIncomeEurMonth: 1000, savingsEur: 1 });
    expect(after.flags.map((flag) => flag.code)).toEqual(expect.arrayContaining(["income_share_high", "reserve_negative"]));
    expect([after.score, after.verdict]).toEqual([before.score, before.verdict]);
    expect(after.subscores).toEqual(before.subscores);
  });
});
