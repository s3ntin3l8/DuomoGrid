/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import type { DeskListing } from "../../web/src/api";
import { applyFilters, DEFAULT_FILTERS, splitOffline, STATUS_TABS } from "../../web/src/filters";
import { statusLabel } from "../../web/src/format";
import { t } from "../../web/src/i18n";

const row = (id: string, status: string, offlineSince: string | null = null) =>
  ({
    id,
    status,
    offlineSince,
    notes: "",
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    listing: { title: id, offer: "buy", propertyType: "apartment", city: "Leipzig", district: null, postalCode: null, street: null },
    analysis: { score: null },
  }) as unknown as DeskListing;

const rows = [row("open", "open"), row("got", "won"), row("gone", "won", "2026-02-01"), row("passed", "pass")];

describe("bought or rented", () => {
  it("has its own tab after the offers, and is not in the open one", () => {
    expect(STATUS_TABS).toEqual(["open", "visit", "offer", "won", "pass", "all"]);
    const count = (status: (typeof STATUS_TABS)[number]) => applyFilters(rows, { ...DEFAULT_FILTERS, status }).length;
    expect(STATUS_TABS.map(count)).toEqual([1, 0, 0, 2, 1, 4]);
  });

  it("is not listed apart when it left the portal", () => {
    expect(splitOffline(rows).offline).toEqual([]);
  });

  it("is named by the offer", () => {
    expect(statusLabel("won")).toBe(t("status.bought"));
    expect(statusLabel("won", true)).toBe(t("status.rented"));
  });
});
