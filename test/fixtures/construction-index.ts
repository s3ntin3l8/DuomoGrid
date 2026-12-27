/** Table 61261-0002 as GENESIS answers: 2010, 2025 and 2026, plus three rows that must not be picked. */

const HEADER =
  "statistics_code;statistics_label;time_code;time_label;time;1_variable_code;1_variable_label;1_variable_attribute_code;1_variable_attribute_label;2_variable_code;2_variable_label;2_variable_attribute_code;2_variable_attribute_label;3_variable_code;3_variable_label;3_variable_attribute_code;3_variable_attribute_label;4_variable_code;4_variable_label;4_variable_attribute_code;4_variable_attribute_label;5_variable_code;5_variable_label;5_variable_attribute_code;5_variable_attribute_label;value;value_unit;value_variable_code;value_variable_label";

const MONTHS: Record<string, string> = { MONAT02: "Februar", MONAT05: "Mai", MONAT08: "August", MONAT11: "November" };

const WITH_VAT = "STEMW1;Indizes einschließlich Umsatzsteuer";
const HOMES = "BPNBK;Wohngebäude";
const BUILDING_WORK = "BAULEISTBW;Bauleistungen am Bauwerk";

function row(year: number, month: string, value: string, vat = WITH_VAT, building = HOMES, work = BUILDING_WORK): string {
  return `61261;Preisindizes für die Bauwirtschaft;JAHR;Jahr;${year};QUARM1;Berichtsmonat im Quartal;${month};${MONTHS[month]};DINSG;Deutschland insgesamt;DG;Deutschland;STEMW1;Messzahlen mit/ohne Umsatzsteuer;${vat};BAUAR1;Gebäudearten;${building};BAUAR4;Bauarbeiten (Hochbau);${work};${value};2021=100;PRE002;Baupreisindizes`;
}

export const CONSTRUCTION_CSV = [
  HEADER,
  row(2026, "MONAT02", "137,0"),
  row(2025, "MONAT05", "133,6"),
  row(2010, "MONAT11", "71,3"),
  row(2026, "MONAT11", "..."),
  row(2026, "MONAT08", "134,6", WITH_VAT, HOMES, "ROHBAUARB;Rohbauarbeiten"),
  row(2026, "MONAT08", "141,7"),
  row(2026, "MONAT08", "141,7", "STEMW2;Indizes ohne Umsatzsteuer"),
  row(2026, "MONAT08", "144,2", WITH_VAT, "BPNG1;Bürogebäude"),
  row(2026, "MONAT05", "140,3"),
  row(2025, "MONAT11", "135,0"),
  row(2010, "MONAT02", "70,2"),
  row(2025, "MONAT08", "134,3"),
  row(2010, "MONAT05", "70,8"),
  row(2025, "MONAT02", "132,6"),
  row(2010, "MONAT08", "71,0"),
  "",
].join("\n");
