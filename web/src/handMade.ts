import type { DeskListing } from "./api";

/** Typed into the desk and linking nowhere, so no portal stands behind it and the portal texts do not apply. */
export const handMade = (listing: DeskListing["listing"]) => listing.source === "manual" && !listing.sourceUrl;
