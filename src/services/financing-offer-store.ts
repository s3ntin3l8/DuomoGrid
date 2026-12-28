import { eq, sql } from "drizzle-orm";
import type { getDb } from "../db/client.js";
import { financingOffers } from "../db/schema.js";
import { computedMonthlyEur } from "../domain/financing-offer.js";

export type FinancingOfferRow = typeof financingOffers.$inferSelect;
/** An offer as the API shows it. */
export type FinancingOfferView = Omit<FinancingOfferRow, "listingId"> & { computedMonthlyEur: number };

export function financingOfferView({ listingId: _listingId, ...offer }: FinancingOfferRow): FinancingOfferView {
  return { ...offer, computedMonthlyEur: computedMonthlyEur(offer) };
}

/** One listing's offers in the order they were added. */
export function readFinancingOffers(db: ReturnType<typeof getDb>, listingId: string): FinancingOfferView[] {
  return db.select().from(financingOffers).where(eq(financingOffers.listingId, listingId)).orderBy(sql`rowid`).all().map(financingOfferView);
}

/** Every listing's offers, read once per response. Each listing's list is in the order they were added. */
export function readAllFinancingOffers(db: ReturnType<typeof getDb>): Map<string, FinancingOfferView[]> {
  const map = new Map<string, FinancingOfferView[]>();
  for (const row of db.select().from(financingOffers).orderBy(sql`rowid`).all()) {
    const list = map.get(row.listingId) ?? [];
    list.push(financingOfferView(row));
    map.set(row.listingId, list);
  }
  return map;
}
