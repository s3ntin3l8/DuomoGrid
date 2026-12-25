/** The popup's requests to the paired server. */
import { getMessage } from "./i18n.js";

/** One POST to the paired server, for a single save and for each plot of an area. */
export async function postListing({ apiUrl, ingestToken }, listing) {
  try {
    const response = await fetch(`${apiUrl}/listings`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${ingestToken}` },
      body: JSON.stringify(listing),
    });
    if (!response.ok) {
      let message = getMessage("rejected", response.status);
      if (response.status === 422) {
        try {
          const body = await response.json();
          if (typeof body?.error === "string" && body.error) message = body.error;
        } catch {
          /* non-JSON body */
        }
      }
      // A wrong or missing token fails every listing alike.
      return { ok: false, message, status: response.status, stop: response.status === 401 || response.status === 503 };
    }
    const body = await response.json();
    return { ok: true, created: Boolean(body.created), saved: body };
  } catch {
    return { ok: false, message: getMessage("unreachable"), unreachable: true, stop: true };
  }
}

async function get({ apiUrl, ingestToken }, path) {
  try {
    const response = await fetch(`${apiUrl}${path}`, { headers: { authorization: `Bearer ${ingestToken}` } });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

/**
 * The stored listing this page would update, by the server's own identity rule (`findExisting`), or null. It only reads:
 * asking with a POST would already have changed the listing.
 */
export async function findSaved(connection, listing) {
  const rows = await get(connection, "/listings");
  if (!Array.isArray(rows)) return null;
  return (
    rows.find((row) => {
      const stored = row?.listing;
      if (!stored) return false;
      if (listing.externalId && stored.externalId === listing.externalId && stored.source === listing.source) return true;
      return Boolean(listing.sourceUrl && listing.sourceUrl.length > 8 && stored.sourceUrl === listing.sourceUrl);
    }) ?? null
  );
}

/** How far the monthly cost is under the budget, negative when over. Null when either is unknown. */
export async function limitDelta(connection, monthlyTotalEur) {
  if (monthlyTotalEur == null) return null;
  const budget = (await get(connection, "/assumptions"))?.assumptions?.monthlyBudgetEur;
  return budget > 0 ? budget - monthlyTotalEur : null;
}
