import { addFinancingOffer, removeFinancingOffer, saveFinancingOffer, type FinancingOffer } from "./api";
import type { OfferActions } from "./listing/FinancingOffers";
import type { RowChange } from "./opinions";

/** The writes of one listing's financing offers. Each puts the server's answer into the row. */
export function offerActions(token: string, listingId: string, changeRow: (id: string, change: RowChange) => void): OfferActions {
  const write = (change: (offers: FinancingOffer[]) => FinancingOffer[]) =>
    changeRow(listingId, (row) => {
      if (!row.financingOffers) return row;
      const financingOffers = change(row.financingOffers);
      return { ...row, financingOffers, financingOfferCount: financingOffers.length };
    });
  // In its place when it is there, else last: the order is that of creation.
  const put = (saved: FinancingOffer) =>
    write((offers) =>
      offers.some((offer) => offer.id === saved.id) ? offers.map((offer) => (offer.id === saved.id ? saved : offer)) : [...offers, saved],
    );
  return {
    add: async (body) => put(await addFinancingOffer(token, listingId, body)),
    save: async (offerId, body) => put(await saveFinancingOffer(token, listingId, offerId, body)),
    remove: async (offerId) => {
      await removeFinancingOffer(token, listingId, offerId);
      write((offers) => offers.filter((offer) => offer.id !== offerId));
    },
  };
}
