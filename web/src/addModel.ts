import type { NewListing } from "./api";
import type { MessageKey } from "./i18n";
import { parseNumber } from "./numbers";

/** What the form holds, as typed. */
export type AddDraft = {
  offer: "buy" | "rent";
  propertyType: string;
  title: string;
  price: string;
  city: string;
  postalCode: string;
  street: string;
  livingArea: string;
  plotArea: string;
  rooms: string;
  yearBuilt: string;
  link: string;
};

export type AddField = Exclude<keyof AddDraft, "offer">;

export const EMPTY_DRAFT: AddDraft = {
  offer: "buy",
  propertyType: "",
  title: "",
  price: "",
  city: "",
  postalCode: "",
  street: "",
  livingArea: "",
  plotArea: "",
  rooms: "",
  yearBuilt: "",
  link: "",
};

const REQUIRED: AddField[] = ["propertyType", "title", "price", "city"];
const AMOUNTS: AddField[] = ["price", "livingArea", "plotArea", "rooms"];

/** What is wrong with each field, in the order of the form. An empty result can be saved. */
export function addProblems(draft: AddDraft): Partial<Record<AddField, MessageKey>> {
  const problems: Partial<Record<AddField, MessageKey>> = {};
  for (const field of Object.keys(EMPTY_DRAFT).filter((key) => key !== "offer") as AddField[]) {
    const text = draft[field].trim();
    if (!text) {
      if (REQUIRED.includes(field)) problems[field] = "add.required";
    } else if (AMOUNTS.includes(field)) {
      if (!((parseNumber(text) ?? 0) > 0)) problems[field] = "add.positive";
    } else if (field === "yearBuilt") {
      const year = parseNumber(text, { whole: true }) ?? 0;
      if (year < 1600 || year > 2100) problems[field] = "add.year";
    } else if (field === "postalCode") {
      if (!/^\d{5}$/.test(text)) problems[field] = "add.badPostalCode";
    } else if (field === "link") {
      if (!/^https?:\/\/\S+$/i.test(text)) problems[field] = "add.badLink";
    }
  }
  return problems;
}

/** The body of `POST /listings`. A field left empty is not sent. */
export function newListing(draft: AddDraft, externalId: string): NewListing {
  const text = (field: AddField) => draft[field].trim() || undefined;
  const amount = (field: AddField, options?: { whole: boolean }) => parseNumber(draft[field], options) ?? undefined;
  return {
    source: "manual",
    externalId,
    sourceUrl: draft.link.trim(),
    offer: draft.offer,
    propertyType: draft.propertyType,
    title: draft.title.trim(),
    priceEur: amount("price")!,
    city: draft.city.trim(),
    postalCode: text("postalCode"),
    street: text("street"),
    livingAreaM2: amount("livingArea"),
    plotAreaM2: amount("plotArea"),
    rooms: amount("rooms"),
    yearBuilt: amount("yearBuilt", { whole: true }),
  };
}

/** `crypto.randomUUID` exists only on https and localhost, and a home server is often reached over plain http. */
export function newExternalId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
