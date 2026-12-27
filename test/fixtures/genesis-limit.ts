/** GENESIS answers for the tests of its request limit: both energy tables, the index and the refusal. */

import { makeZipOf } from "../helpers/xlsx.js";
import { CONSTRUCTION_CSV } from "./construction-index.js";

export const LIMIT_BODY = {
  Code: 6,
  Content: "Die Anzahl Ihrer parallelen Requests übersteigt das zulässige Limit.",
  Type: "ERROR",
};

export const limitResponse = () => new Response(JSON.stringify(LIMIT_BODY), { status: 404 });

/** A zip with one price for each consumption class, so either energy table finds its own. */
export function energyCsv(): Uint8Array<ArrayBuffer> {
  const csv = [
    "time;1_variable_attribute_label;4_variable_attribute_label;value",
    "2026;1. Halbjahr;2 500 bis unter 5 000 KWh;0,36",
    "2026;1. Halbjahr;5 600 bis unter 55 600 KWh;0,12",
  ].join("\n");
  return new Uint8Array(makeZipOf({ "table.csv": csv }));
}

/** The good answer to a request, by the table it names. */
export function genesisAnswer(init?: RequestInit): Response {
  return String(init?.body).includes("61261-0002")
    ? new Response(new Uint8Array(makeZipOf({ "table.csv": CONSTRUCTION_CSV })))
    : new Response(energyCsv());
}
