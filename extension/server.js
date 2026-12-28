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

/** Tells the server that the portal no longer has this listing. It ignores one that is not saved. */
export async function postOffline({ apiUrl, ingestToken }, { source, externalId, sourceUrl }) {
  try {
    const response = await fetch(`${apiUrl}/listings/offline`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${ingestToken}` },
      body: JSON.stringify({ source, externalId, sourceUrl }),
    });
    return response.ok ? { ok: true } : { ok: false, status: response.status };
  } catch {
    return { ok: false, unreachable: true };
  }
}

/**
 * The stored listing this page would update, by the server's own identity rule (`findExisting`), null when there is
 * none, or undefined when the list could not be read. It only reads: asking with a POST would already have changed the
 * listing.
 */
export async function findSaved(connection, listing) {
  const rows = await get(connection, "/listings");
  if (!Array.isArray(rows)) return undefined;
  return (
    rows.find((row) => {
      const stored = row?.listing;
      if (!stored) return false;
      if (listing.externalId && stored.externalId === listing.externalId && stored.source === listing.source) return true;
      return Boolean(listing.sourceUrl && listing.sourceUrl.length > 8 && stored.sourceUrl === listing.sourceUrl);
    }) ?? null
  );
}

/**
 * How far the monthly figure the budget is checked against (the owner's share of a multi-family house, else the whole
 * cost) is under it, negative when over. Null when either is unknown.
 */
export async function limitDelta(connection, monthlyEur) {
  if (monthlyEur == null) return null;
  const budget = (await get(connection, "/assumptions"))?.assumptions?.monthlyBudgetEur;
  return budget > 0 ? budget - monthlyEur : null;
}
