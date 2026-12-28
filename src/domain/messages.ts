/**
 * Every sentence of the analysis, in English and German. `analyze()` picks a code and the values the sentence needs;
 * the English fields of its answer are these templates filled in, and the desk fills them again in its own language.
 *
 * In a template `{name}` is a text or a plain number, `{name:figure}` a grouped amount with up to two decimals and
 * `{name:fixed2}` exactly two decimals. The caller says how a number is written. No Node import: the desk bundles this.
 */

export type MessageLanguage = "en" | "de";
export type NumberStyle = "plain" | "figure" | "fixed2";
export type FormatNumber = (value: number, style: NumberStyle) => string;
export type MessageParams = Record<string, string | number>;

/** A template, or the choice of one by the values it was given. */
type Template = string | ((params: MessageParams) => string);
type Both<T> = Record<MessageLanguage, T>;
type FlagEntry = Both<{ title: Template; detail: Template }>;

const flag = (titleEn: Template, detailEn: Template, titleDe: Template, detailDe: Template): FlagEntry => ({
  en: { title: titleEn, detail: detailEn },
  de: { title: titleDe, detail: detailDe },
});

const has = (params: MessageParams, key: string) => params[key] != null;

function leaseholdDetail(language: MessageLanguage): Template {
  const en = {
    rent: "Not freehold. Ground rent is about {groundRent} EUR per month, on top of the loan.",
    noRent: "Not freehold. The price per square meter is not comparable with freehold homes.",
    quoted: ' Read from the description: "{quote}" Check the land register.',
    read: " Read from the description. Check the land register.",
  };
  const de = {
    rent: "Kein Volleigentum. Der Erbbauzins beträgt etwa {groundRent} EUR im Monat, zusätzlich zum Darlehen.",
    noRent: "Kein Volleigentum. Der Preis je Quadratmeter ist nicht mit Objekten im Volleigentum vergleichbar.",
    quoted: " Aus der Beschreibung gelesen: „{quote}“ Bitte das Grundbuch prüfen.",
    read: " Aus der Beschreibung gelesen. Bitte das Grundbuch prüfen.",
  };
  const text = language === "en" ? en : de;
  return (p) => (has(p, "groundRent") ? text.rent : text.noRent) + (has(p, "quote") ? text.quoted : has(p, "fromDescription") ? text.read : "");
}

function overBudgetDetail(language: MessageLanguage): Template {
  const whole = {
    en: "Loan, condo fee, heating, ground rent, property tax and, for a house, the upkeep and insurance it carries together sit above the budget you set.",
    de: "Kreditrate, Hausgeld, Heizung, Erbbauzins, Grundsteuer und bei einem Haus auch Instandhaltung und Versicherung liegen zusammen über dem gesetzten Budget.",
  };
  const share = {
    en: "What the rents leave of the loan and the running costs, your own share each month, is above the budget you set.",
    de: "Was nach den Mieten von Kreditrate und laufenden Kosten bleibt, dein eigener Anteil im Monat, liegt über dem gesetzten Budget.",
  };
  return (p) => (has(p, "ownShare") ? share : whole)[language];
}

function landTotalsDetail(language: MessageLanguage): Template {
  return (p) => {
    const zone = has(p, "zone") ? " ({zone})" : "";
    if (language === "en") {
      const living = has(p, "perLiving") ? ", {perLiving:figure} EUR/m2 of living area" : "";
      const caveat = has(p, "approximate") ? " The listing's location is approximate, so the zone may not be the one this building is in." : "";
      return `The Bodenrichtwert is {eur:figure} EUR/m2 of land${zone}, about {total:figure} EUR for this {plot:figure} m2 plot. The asking price is {price:figure} EUR${living}. This compares the two totals in EUR. It does not compare the land value with the price per m2 of living area.${caveat}`;
    }
    const living = has(p, "perLiving") ? ", das sind {perLiving:figure} EUR/m² Wohnfläche" : "";
    const caveat = has(p, "approximate") ? " Die Lage des Angebots ist nur ungefähr, die Zone muss also nicht die dieses Gebäudes sein." : "";
    return `Der Bodenrichtwert beträgt {eur:figure} EUR/m² Boden${zone}, etwa {total:figure} EUR für dieses Grundstück mit {plot:figure} m². Der Angebotspreis ist {price:figure} EUR${living}. Verglichen werden die beiden Summen in EUR, nicht der Bodenwert mit dem Preis je m² Wohnfläche.${caveat}`;
  };
}

function landUnitDetail(noPlot: boolean, language: MessageLanguage): Template {
  return (p) => {
    const zone = has(p, "zone") ? " ({zone})" : "";
    if (language === "en") {
      const caveat = has(p, "approximate") ? " The listing's location is approximate, so the zone may not be the one this building is in." : "";
      const rest = noPlot
        ? "The asking price is {price:figure} EUR. There is no plot area, so this is not a comparison of two totals."
        : "The asking price is {perLiving:figure} EUR/m2 of living area. These are not the same unit.";
      return `The Bodenrichtwert is {eur:figure} EUR/m2 of land${zone}. ${rest}${caveat}`;
    }
    const caveat = has(p, "approximate") ? " Die Lage des Angebots ist nur ungefähr, die Zone muss also nicht die dieses Gebäudes sein." : "";
    const rest = noPlot
      ? "Der Angebotspreis ist {price:figure} EUR. Eine Grundstücksfläche fehlt, zwei Summen lassen sich also nicht vergleichen."
      : "Der Angebotspreis ist {perLiving:figure} EUR/m² Wohnfläche. Das sind verschiedene Einheiten.";
    return `Der Bodenrichtwert beträgt {eur:figure} EUR/m² Boden${zone}. ${rest}${caveat}`;
  };
}

function districtDetail(language: MessageLanguage): Template {
  return (p) => {
    const house = p.kind === "house";
    if (language === "en") {
      const kind = house ? "detached one- and two-family houses" : "used apartments";
      const excluded = house ? " Terraced and semi-detached houses are not in this figure." : "";
      return `Asking price is {price:figure} EUR/m2 of living area. The district sale band for ${kind} in {name} ({year}) is "{band}". This is not the value of this building.${excluded}`;
    }
    const kind = house ? "freistehende Ein- und Zweifamilienhäuser" : "Wohnungen aus dem Bestand";
    const excluded = house ? " Reihenhäuser und Doppelhaushälften sind darin nicht enthalten." : "";
    return `Der Angebotspreis ist {price:figure} EUR/m² Wohnfläche. Die Kaufpreisspanne im Kreis für ${kind} in {name} ({year}) ist „{band}“. Das ist nicht der Wert dieses Gebäudes.${excluded}`;
  };
}

function parkingDetail(language: MessageLanguage): Template {
  return (p) => {
    const one = p.spaces === 1;
    if (language === "en") {
      const count = has(p, "assumed") ? "One space is assumed because the exposé gives no number. " : "";
      const reading = has(p, "difference")
        ? "The exposé gives one price, read here as the price per space. If it is the total for all {spaces} spaces, the cash needed is {difference:figure} EUR lower. "
        : "";
      return `{spaces} ${one ? "space" : "spaces"} at {unit:figure} EUR, {total:figure} EUR in all. ${count}${reading}It is added to the amount that transfer tax, notary, land register and commission are charged on, and to the cash needed. If you do not want the space, ask whether it can be left out.`;
    }
    const count = has(p, "assumed") ? "Angenommen ist ein Stellplatz, weil das Exposé keine Anzahl nennt. " : "";
    const reading = has(p, "difference")
      ? "Das Exposé nennt einen Preis, hier als Preis je Stellplatz gelesen. Ist es der Gesamtpreis für alle {spaces} Stellplätze, sinkt das benötigte Eigenkapital um {difference:figure} EUR. "
      : "";
    return `{spaces} ${one ? "Stellplatz" : "Stellplätze"} zu {unit:figure} EUR, insgesamt {total:figure} EUR. ${count}${reading}Der Betrag zählt zur Grundlage für Grunderwerbsteuer, Notar, Grundbuch und Provision und zum benötigten Eigenkapital. Wird der Stellplatz nicht gewünscht, lohnt die Frage, ob er entfallen kann.`;
  };
}

const same = (title: string, detail: Template) => ({ title, detail });

function floodDetail(language: MessageLanguage): Template {
  const how: Record<string, Both<string>> = {
    high: { en: "frequent floods", de: "häufige Hochwasser" },
    medium: { en: "medium probability, roughly once in 100 years", de: "mittlere Wahrscheinlichkeit, etwa einmal in 100 Jahren" },
    low: { en: "only in extreme floods", de: "nur bei extremen Hochwassern" },
  };
  return (p) => {
    const likelihood = how[String(p.likelihood)]?.[language] ?? "{likelihood}";
    return language === "en"
      ? `The point lies in a mapped river flood zone (${likelihood}), according to the BfG flood map. Check the building insurance and past damage.`
      : `Der Punkt liegt in einem kartierten Überschwemmungsgebiet (${likelihood}), laut Hochwasserkarte der BfG. Versicherbarkeit und frühere Schäden prüfen.`;
  };
}

function heritageTitle(language: MessageLanguage): Template {
  return (p) => {
    if (has(p, "building")) return language === "en" ? "Protected building" : "Geschütztes Baudenkmal";
    if (has(p, "group")) return language === "en" ? "Protected group of buildings" : "Geschütztes Ensemble";
    return language === "en" ? "Archaeological site" : "Bodendenkmal";
  };
}

function heritageDetail(language: MessageLanguage): Template {
  const en = {
    building: "Bavaria's heritage map names a protected building at this point (© BLfD). Changes to it need permission and are often more expensive.",
    group: "The point lies in a protected group of buildings (© BLfD). Changes to the outside may need permission.",
    site: "A known archaeological site lies at this point (© BLfD). Digging may need permission.",
    both: "The point lies in a protected group of buildings and on a known archaeological site (© BLfD). Changes outside and digging may need permission.",
  };
  const de = {
    building: "Die bayerische Denkmalkarte nennt an diesem Punkt ein Baudenkmal (© BLfD). Änderungen brauchen eine Erlaubnis und sind oft teurer.",
    group: "Der Punkt liegt in einem geschützten Ensemble (© BLfD). Änderungen am Äußeren können erlaubnispflichtig sein.",
    site: "An diesem Punkt liegt ein bekanntes Bodendenkmal (© BLfD). Erdarbeiten können erlaubnispflichtig sein.",
    both: "Der Punkt liegt in einem geschützten Ensemble und auf einem bekannten Bodendenkmal (© BLfD). Änderungen am Äußeren und Erdarbeiten können erlaubnispflichtig sein.",
  };
  const words = language === "en" ? en : de;
  return (p) => {
    if (has(p, "building")) return words.building;
    if (has(p, "group")) return has(p, "site") ? words.both : words.group;
    return words.site;
  };
}

export const FLAGS = {
  rental_listing: flag(
    "Rental listing",
    "Purchase costs and financing do not apply. Cold rent, area, and energy are what this row is for.",
    "Mietangebot",
    "Kaufnebenkosten und Finanzierung entfallen. Hier zählen Kaltmiete, Fläche und Energie.",
  ),
  leasehold: flag("Leasehold", leaseholdDetail("en"), "Erbbaurecht", leaseholdDetail("de")),
  flood_zone: flag("Flood zone", floodDetail("en"), "Überschwemmungsgebiet", floodDetail("de")),
  heritage_protected: flag(heritageTitle("en"), heritageDetail("en"), heritageTitle("de"), heritageDetail("de")),
  listed_building: flag(
    "Listed building",
    "Tax depreciation can help. Facade, windows, and floor plan are often restricted and more expensive to change.",
    "Denkmalschutz",
    "Die steuerliche Abschreibung kann helfen. Änderungen an Fassade, Fenstern und Grundriss sind oft eingeschränkt und teurer.",
  ),
  energy_certificate_missing: flag(
    "Energy certificate missing",
    "Without a class or a figure, future heating cost is a guess. Ask for it before making an offer.",
    "Energieausweis fehlt",
    "Ohne Klasse oder Kennwert sind die künftigen Heizkosten geraten. Vor einem Angebot danach fragen.",
  ),
  consumption_certificate: flag(
    "Consumption certificate",
    "The figure depends on how the last occupants lived. A demand certificate says more about the building.",
    "Verbrauchsausweis",
    "Der Kennwert hängt davon ab, wie die letzten Bewohner gelebt haben. Ein Bedarfsausweis sagt mehr über das Gebäude.",
  ),
  oil_heating: flag(
    "Oil or night-storage heating",
    "Oil or night-storage heat often means a replacement within a few years. That belongs in the negotiation.",
    "Öl- oder Nachtspeicherheizung",
    "Öl- oder Nachtspeicherheizungen müssen oft in wenigen Jahren ersetzt werden. Das gehört in die Preisverhandlung.",
  ),
  gas_heating: flag(
    "Fossil heating may need replacing",
    "The heating runs on gas. Rules under the German heating law (GEG) can force a replacement or a switch to renewable heat. Ask how old the boiler is and budget for it.",
    "Fossile Heizung muss eventuell ersetzt werden",
    "Geheizt wird mit Gas. Das Gebäudeenergiegesetz (GEG) kann einen Austausch oder den Umstieg auf erneuerbare Wärme erzwingen. Nach dem Alter des Kessels fragen und die Kosten einplanen.",
  ),
  unrenovated: flag(
    "Unrenovated building",
    "Built in {year}, class {energyClass}, no visible renovation after 2010.",
    "Unsaniertes Gebäude",
    "Baujahr {year}, Klasse {energyClass}, keine erkennbare Sanierung nach 2010.",
  ),
  below_ground: flag(
    "Below-ground floor",
    "Light, moisture, and resale are more fragile for basement flats.",
    "Souterrain",
    "Licht, Feuchtigkeit und Wiederverkauf sind bei Souterrainwohnungen heikler.",
  ),
  high_condo_fee: flag(
    "High condo fee",
    "{perM2:fixed2} EUR/m2 per month. Check the reserve and the management cost.",
    "Hohes Hausgeld",
    "{perM2:fixed2} EUR/m² im Monat. Rücklage und Verwaltungskosten prüfen.",
  ),
  equity_short: flag(
    "Equity does not cover purchase costs",
    "Many lenders will finance the price, but not transfer tax, the notary, or the agent.",
    "Eigenkapital deckt die Kaufnebenkosten nicht",
    "Viele Banken finanzieren den Kaufpreis, aber nicht Grunderwerbsteuer, Notar oder Makler.",
  ),
  condo_fee_missing: flag(
    "Condo fee missing",
    "Without the condo fee the monthly cost is incomplete. It is usually in the costs section of the listing.",
    "Hausgeld fehlt",
    "Ohne Hausgeld sind die monatlichen Kosten unvollständig. Meist steht es im Kostenabschnitt des Angebots.",
  ),
  no_commission: flag(
    "No buyer commission",
    "The buyer commission is zero, which lowers the cash needed at closing.",
    "Keine Käuferprovision",
    "Die Käuferprovision ist null. Das senkt das benötigte Eigenkapital.",
  ),
  commission_assumed: flag(
    "Commission assumed",
    "The listing did not state one. Calculated with a {percent} percent buyer share.",
    "Provision angenommen",
    "Das Angebot nennt keine. Gerechnet ist mit {percent} Prozent Käuferanteil.",
  ),
  tenant_occupied: flag(
    "Tenant occupied",
    "Moving in depends on notice rules. For an investment, set the rent against the condo fee.",
    "Vermietet",
    "Ein Einzug hängt von den Kündigungsregeln ab. Als Kapitalanlage die Miete dem Hausgeld gegenüberstellen.",
  ),
  below_city_guide: flag(
    "Below the city guide price",
    "{percent} percent under a rough {guide} EUR/m2 for existing apartments. Location and condition often explain the gap.",
    "Unter dem Richtpreis der Stadt",
    "{percent} Prozent unter groben {guide} EUR/m² für Bestandswohnungen. Lage und Zustand erklären den Abstand oft.",
  ),
  above_city_guide: flag(
    "Well above the city guide price",
    "{percent} percent over a rough {guide} EUR/m2. A new build or a micro-location can justify that, or not.",
    "Deutlich über dem Richtpreis der Stadt",
    "{percent} Prozent über groben {guide} EUR/m². Ein Neubau oder die Mikrolage kann das rechtfertigen, oder auch nicht.",
  ),
  income_share_high: flag(
    "High share of your income",
    (p) =>
      `${has(p, "rent") ? "The warm rent" : "The monthly cost"} is {percent:figure} % of your net household income. A common rule of thumb is to stay at or below about 35 %.`,
    "Hoher Anteil am Einkommen",
    (p) =>
      `${has(p, "rent") ? "Die Warmmiete ist" : "Die monatlichen Kosten sind"} {percent:figure} % deines Haushaltsnettoeinkommens. Eine gängige Faustregel sind höchstens etwa 35 %.`,
  ),
  reserve_negative: flag(
    "Equity is more than your savings",
    "The equity planned for this purchase is {short:figure} EUR more than the savings you entered.",
    "Eigenkapital übersteigt deine Ersparnisse",
    "Das für diesen Kauf geplante Eigenkapital liegt {short:figure} EUR über den eingetragenen Ersparnissen.",
  ),
  over_budget: flag("Above the monthly budget", overBudgetDetail("en"), "Über dem Monatsbudget", overBudgetDetail("de")),
  new_build: flag(
    "New build",
    "Warranty and energy use are usually easier. Still read the condo fee and the maintenance reserve.",
    "Neubau",
    "Gewährleistung und Energieverbrauch sind meist unkomplizierter. Hausgeld und Instandhaltungsrücklage trotzdem lesen.",
  ),
  energy_good: flag(
    "Energy is not a concern",
    "Class {energyClass}. Heating load is not the first argument against this home.",
    "Energie ist unkritisch",
    "Klasse {energyClass}. Der Heizbedarf ist nicht das erste Argument gegen dieses Objekt.",
  ),
  foreclosure: flag(
    "Foreclosure auction",
    "Viewing, vacancy, and the bidding process are not a normal purchase contract.",
    "Zwangsversteigerung",
    "Besichtigung, Räumung und Bietverfahren laufen anders als bei einem normalen Kaufvertrag.",
  ),
  land_under_value: flag(
    "Asking price is under the plot's land value",
    landTotalsDetail("en"),
    "Angebotspreis unter dem Bodenwert des Grundstücks",
    landTotalsDetail("de"),
  ),
  land_against_value: flag(
    "Asking price against the Bodenrichtwert",
    landTotalsDetail("en"),
    "Angebotspreis gegenüber dem Bodenrichtwert",
    landTotalsDetail("de"),
  ),
  land_no_plot_area: {
    en: same("Bodenrichtwert is a land value", landUnitDetail(true, "en")),
    de: same("Der Bodenrichtwert ist ein Bodenwert", landUnitDetail(true, "de")),
  },
  land_other_unit: {
    en: same("Bodenrichtwert is a land value", landUnitDetail(false, "en")),
    de: same("Der Bodenrichtwert ist ein Bodenwert", landUnitDetail(false, "de")),
  },
  below_district_band: flag("Below the district sale band", districtDetail("en"), "Unter der Kaufpreisspanne im Kreis", districtDetail("de")),
  above_district_band: flag("Above the district sale band", districtDetail("en"), "Über der Kaufpreisspanne im Kreis", districtDetail("de")),
  inside_district_band: flag("Inside the district sale band", districtDetail("en"), "Innerhalb der Kaufpreisspanne im Kreis", districtDetail("de")),
  deadline_passed: flag(
    "Application deadline has passed",
    "Applications closed on {date}.",
    "Bewerbungsfrist abgelaufen",
    "Bewerbungen waren bis {date} möglich.",
  ),
  deadline_soon: flag(
    (p) => `Application deadline in {days} ${p.days === 1 ? "day" : "days"}`,
    "Apply by {date}.",
    (p) => `Bewerbungsfrist in {days} ${p.days === 1 ? "Tag" : "Tagen"}`,
    "Bewerbung bis {date}.",
  ),
  duty_to_build: flag("Duty to build", 'The seller states: "{text}"', "Bauverpflichtung", "Angabe des Anbieters: „{text}“"),
  parking_separate: flag("Parking is priced separately", parkingDetail("en"), "Stellplatz kostet extra", parkingDetail("de")),
  price_reduced: flag(
    "Price has been reduced",
    (p) =>
      `Down {down:figure} EUR ({percent:figure} percent) from the first known {first:figure} EUR, cut ${p.times === 1 ? "once" : "{times} times"}. A seller who has cut before may be open to a further offer.`,
    "Preis wurde gesenkt",
    (p) =>
      `{down:figure} EUR ({percent:figure} Prozent) unter dem ersten bekannten Preis von {first:figure} EUR, ${p.times === 1 ? "einmal" : "{times}-mal"} gesenkt. Wer schon gesenkt hat, ist vielleicht für ein weiteres Angebot offen.`,
  ),
  long_on_market: flag(
    "Long on the market",
    "Online on the portal for {days} days. That can mean room to negotiate, or a reason the market has passed on it.",
    "Lange am Markt",
    "Seit {days} Tagen auf dem Portal. Das kann Verhandlungsspielraum bedeuten oder einen Grund haben, aus dem niemand zugreift.",
  ),
  below_portal_estimate: flag(
    "Below the portal's own estimate",
    "{percent:figure} percent under the portal's {estimate:figure} EUR/m2 for similar objects. The portal does not say which area that covers, and it is not part of the score.",
    "Unter der Schätzung des Portals",
    "{percent:figure} Prozent unter den {estimate:figure} EUR/m², die das Portal für ähnliche Objekte nennt. Das Portal sagt nicht, für welches Gebiet das gilt, und es zählt nicht in die Bewertung.",
  ),
  above_portal_estimate: flag(
    "Above the portal's own estimate",
    "{percent:figure} percent over the portal's {estimate:figure} EUR/m2 for similar objects. The portal does not say which area that covers, and it is not part of the score.",
    "Über der Schätzung des Portals",
    "{percent:figure} Prozent über den {estimate:figure} EUR/m², die das Portal für ähnliche Objekte nennt. Das Portal sagt nicht, für welches Gebiet das gilt, und es zählt nicht in die Bewertung.",
  ),
  special_levy: flag(
    "Special levy mentioned",
    'The description mentions a special levy: "{quote}" Ask the management for the minutes and the reserve.',
    "Sonderumlage erwähnt",
    "Die Beschreibung nennt eine Sonderumlage: „{quote}“ Bei der Verwaltung nach Protokollen und Rücklage fragen.",
  ),
  leasehold_in_text: flag(
    "Leasehold mentioned in the text",
    'The listing is not marked as leasehold, but the description says: "{quote}" Check the land register before you rely on the price per square meter.',
    "Erbbaurecht im Text erwähnt",
    "Das Angebot ist nicht als Erbbaurecht gekennzeichnet, aber die Beschreibung sagt: „{quote}“ Vor dem Vergleich des Quadratmeterpreises das Grundbuch prüfen.",
  ),
} satisfies Record<string, FlagEntry>;

export type FlagCode = keyof typeof FLAGS;

export const SUBSCORE_LABELS = {
  price: { en: "Price", de: "Preis" },
  energy: { en: "Energy", de: "Energie" },
  costs: { en: "Purchase costs", de: "Kaufnebenkosten" },
  budget: { en: "Affordability", de: "Bezahlbarkeit" },
  data: { en: "Data", de: "Daten" },
} satisfies Record<string, Both<string>>;

/** What follows a price note when the price history adds a bonus. */
function bonus(language: MessageLanguage, p: MessageParams): string {
  if (p.bonus === "cut") return language === "en" ? " · price cut by {bonusPercent} percent" : " · Preis um {bonusPercent} Prozent gesenkt";
  if (p.bonus === "online") return language === "en" ? " · online for {bonusDays} days" : " · seit {bonusDays} Tagen online";
  return "";
}

const priced = (en: Template, de: Template): Both<Template> => {
  const note = (language: MessageLanguage, base: Template): Template => (p) => (typeof base === "function" ? base(p) : base) + bonus(language, p);
  return { en: note("en", en), de: note("de", de) };
};

/** What follows an energy note: the one adjustment for the heating, and where its fuel was read. */
function heating(language: MessageLanguage, p: MessageParams): string {
  const adjustments: Record<string, Both<string>> = {
    oil: { en: " · oil or night storage", de: " · Öl oder Nachtspeicher" },
    gas: { en: " · gas heating", de: " · Gasheizung" },
    heating_age: { en: " · heating from {heatingYear}", de: " · Heizung von {heatingYear}" },
    heatpump: { en: " · heat pump or district heat", de: " · Wärmepumpe oder Fernwärme" },
  };
  const adjustment = typeof p.adjustment === "string" ? (adjustments[p.adjustment]?.[language] ?? "") : "";
  if (!has(p, "fromDescription")) return adjustment;
  return adjustment + (language === "en" ? " · heat source from the description" : " · Energieträger aus der Beschreibung");
}

const heated = (en: string, de: string): Both<Template> => ({ en: (p) => en + heating("en", p), de: (p) => de + heating("de", p) });

function bandNote(language: MessageLanguage): Template {
  return (p) => {
    const position: Record<string, Both<string>> = { below: { en: "Below", de: "Unter" }, inside: { en: "Inside", de: "Innerhalb" }, above: { en: "Above", de: "Über" } };
    const word = position[String(p.position)]?.[language] ?? "{position}";
    if (language === "en") return `${word} the {year} district sale band for {name} ({band} EUR/m2)${has(p, "open") ? ", which has no upper end" : ""}`;
    return `${word} der Kaufpreisspanne {year} für {name} ({band} EUR/m²)${has(p, "open") ? ", die nach oben offen ist" : ""}`;
  };
}

const costsNote =
  (language: MessageLanguage): Template =>
  (p) => {
    const assumed = has(p, "commissionAssumed") ? (language === "en" ? " · commission assumed" : " · Provision angenommen") : "";
    if (language === "en") return `Purchase costs are {percent} percent of the ${has(p, "parking") ? "price plus parking" : "price"}${assumed}`;
    return `Die Kaufnebenkosten sind {percent} Prozent ${has(p, "parking") ? "von Preis plus Stellplatz" : "des Preises"}${assumed}`;
  };

/** The general target, or the one of the property type named in `targetType`. */
function targetNote(language: MessageLanguage): Template {
  const types: Record<string, Both<string>> = {
    apartment: { en: " for apartments", de: " für Wohnungen" },
    house: { en: " for houses", de: " für Häuser" },
    multi: { en: " for multi-family houses", de: " für Mehrfamilienhäuser" },
  };
  return (p) => {
    const type = typeof p.targetType === "string" ? (types[p.targetType]?.[language] ?? "") : "";
    return language === "en" ? `Against your target${type} of {reference} EUR/m2` : `Gemessen am eigenen Zielpreis${type} von {reference} EUR/m²`;
  };
}

export const NOTES = {
  price_none: priced("No target and no city guide price", "Kein Zielpreis und kein Richtpreis der Stadt"),
  price_leasehold: priced("Leasehold — do not compare this price with freehold", "Erbbaurecht: diesen Preis nicht mit Volleigentum vergleichen"),
  price_leasehold_m2: priced(
    "Leasehold — do not compare this price per square meter with freehold",
    "Erbbaurecht: diesen Quadratmeterpreis nicht mit Volleigentum vergleichen",
  ),
  price_target: priced(targetNote("en"), targetNote("de")),
  price_guide: priced("Against a guide of {reference} EUR/m2", "Gemessen an einem Richtpreis von {reference} EUR/m²"),
  price_district_band: priced(bandNote("en"), bandNote("de")),
  price_plot: priced("Plot, no living-area comparison", "Grundstück, kein Vergleich je Wohnfläche"),
  energy_missing: heated("Energy certificate missing", "Energieausweis fehlt"),
  energy_class: heated("Class {energyClass}", "Klasse {energyClass}"),
  energy_class_estimated: heated("Class {energyClass}, figure estimated from the class", "Klasse {energyClass}, Kennwert aus der Klasse geschätzt"),
  energy_kwh: heated("{kwh} kWh/(m2*a)", "{kwh} kWh/(m²·a)"),
  costs_no_state: { en: "State is missing, so transfer tax is open", de: "Das Bundesland fehlt, die Grunderwerbsteuer ist daher offen" },
  costs_load: { en: costsNote("en"), de: costsNote("de") },
  budget_none: { en: "No monthly budget set", de: "Kein Monatsbudget gesetzt" },
  budget_inside: { en: "Inside the budget you set", de: "Innerhalb des gesetzten Budgets" },
  budget_over: { en: "{percent} percent over the budget", de: "{percent} Prozent über dem Budget" },
  data_fields: { en: "{present} of {total} core fields are present", de: "{present} von {total} Kernangaben sind vorhanden" },
} satisfies Record<string, Both<Template>>;

export type NoteCode = keyof typeof NOTES;

export const VERDICTS: Record<string, Both<string>> = {
  rent: { en: "rent", de: "Miete" },
  workable: { en: "workable", de: "machbar" },
  "worth a look": { en: "worth a look", de: "einen Blick wert" },
  mixed: { en: "mixed", de: "gemischt" },
  careful: { en: "careful", de: "Vorsicht" },
  "not scored": { en: "not scored", de: "ohne Bewertung" },
};

export const FLAG_CODES = Object.keys(FLAGS) as FlagCode[];
export const NOTE_CODES = Object.keys(NOTES) as NoteCode[];
export const SUBSCORE_KEYS = Object.keys(SUBSCORE_LABELS);

/** The entry for a code, never one inherited from `Object.prototype`. */
function entry<T>(table: Record<string, T>, code: string | null | undefined): T | null {
  return code != null && Object.hasOwn(table, code) ? (table[code] ?? null) : null;
}

/** Null when a value the sentence needs is not there, so an unknown is never written as anything. */
function fill(template: Template, params: MessageParams, format: FormatNumber): string | null {
  let missing = false;
  const text = (typeof template === "function" ? template(params) : template).replace(/\{(\w+)(?::(figure|fixed2))?\}/g, (whole, name: string, style?: NumberStyle) => {
    const value = params[name];
    if (value == null) {
      missing = true;
      return whole;
    }
    return typeof value === "number" ? format(value, style ?? "plain") : value;
  });
  return missing ? null : text;
}

/** A flag in a language. A code this module does not know keeps the English text it came with. */
export function flagText(
  value: { code?: string; params?: MessageParams; title: string; detail: string },
  language: MessageLanguage,
  format: FormatNumber,
): { title: string; detail: string } {
  const found = entry<FlagEntry>(FLAGS, value.code);
  const title = found && fill(found[language].title, value.params ?? {}, format);
  const detail = found && fill(found[language].detail, value.params ?? {}, format);
  return title != null && detail != null ? { title, detail } : { title: value.title, detail: value.detail };
}

/** A subscore's label and note in a language, with the same fallback. */
export function subscoreText(
  value: { key: string; label: string; note: string; noteCode?: string | null; noteParams?: MessageParams },
  language: MessageLanguage,
  format: FormatNumber,
): { label: string; note: string } {
  const label = entry<Both<string>>(SUBSCORE_LABELS, value.key)?.[language] ?? value.label;
  const found = entry<Both<Template>>(NOTES, value.noteCode);
  const note = found && fill(found[language], value.noteParams ?? {}, format);
  return { label, note: note ?? value.note };
}

export function verdictText(verdict: string, language: MessageLanguage): string {
  return entry(VERDICTS, verdict)?.[language] ?? verdict;
}
