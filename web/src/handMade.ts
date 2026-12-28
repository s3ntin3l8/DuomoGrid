import type { DeskListing } from "./api";

/** Typed into the desk, so its figures are the household's own and the portal texts do not apply. */
export const handMade = (listing: DeskListing["listing"]) => listing.source === "manual";

/** Typed into the desk and linking nowhere, so there is no portal page it could disappear from. */
export const noPortalPage = (listing: DeskListing["listing"]) => handMade(listing) && !listing.sourceUrl;
