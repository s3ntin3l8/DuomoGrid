/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LISTING_CHANGES_SCHEMA } from "../../src/mcp/listing-changes";
import type { DeskListing, ListingProposal } from "../../web/src/api";
import { ChatProposal, DeskProposals, useProposalCards, type ProposalCards, type ProposalDesk } from "../../web/src/ChatProposal";
import { saveNumberStyle } from "../../web/src/format";
import { saveLanguage } from "../../web/src/i18n";
import { Toaster } from "../../web/src/ui/Toast";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let cards: ProposalCards;

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = "";
  saveLanguage("en");
  saveNumberStyle("en");
});

const row = {
  id: "a",
  status: "open",
  notes: "",
  offlineSince: null,
  descriptionFindings: {},
  listing: { title: "Home a", offer: "buy" },
} as unknown as DeskListing;

const desk: ProposalDesk = { rows: [row], states: [], save: vi.fn(async () => {}), read: vi.fn(async () => {}), events: vi.fn(), checklist: vi.fn() };

function Harness() {
  cards = useProposalCards();
  return (
    <DeskProposals.Provider value={desk}>
      {cards.cards.map((card) => (
        <ChatProposal key={card.proposal.id} card={card} cards={cards} />
      ))}
      <Toaster />
    </DeskProposals.Provider>
  );
}

/** The name and the value of each row of a card that proposes these values. */
async function show(values: [field: string, after: unknown][]): Promise<[string, string][]> {
  const proposal: ListingProposal = {
    id: "p1",
    listingId: "a",
    title: "Home a",
    fields: values.map(([field, after]) => ({ field, before: null, after, source: "user", note: "" })),
    changes: { valuation: {} },
  };
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root!.render(<Harness />));
  await act(async () => cards.add(0, [proposal]));
  return [...document.querySelectorAll(".chat-proposal li")].map((item) => [
    item.querySelector("label")!.textContent!,
    item.querySelector("strong")!.textContent!,
  ]);
}

describe("the fields of a proposal card", () => {
  const { properties } = LISTING_CHANGES_SCHEMA;
  const keys = [...Object.keys(properties), ...Object.keys(properties.valuation.properties).map((key) => `valuation.${key}`)];

  it.each(["en", "de"] as const)("names every field that can be changed (%s)", async (language) => {
    saveLanguage(language);
    const rows = await show(keys.map((key) => [key, null]));
    expect(rows).toHaveLength(keys.length);
    expect(keys.filter((key, index) => rows[index][0] === key)).toEqual([]);
  });

  const proposed: [string, unknown][] = [
    ["condoFeeEur", 285],
    ["commissionPercent", 3.57],
    ["energyKwh", 1000],
    ["yearRefurbished", 1998],
  ];

  it("writes the values with their units in English", async () => {
    expect(await show(proposed)).toEqual([
      ["Condo fee", "New: €285"],
      ["Commission", "New: 3.57%"],
      ["Energy figure", "New: 1,000 kWh/m²·a"],
      ["Year refurbished", "New: 1998"],
    ]);
  });

  it("writes the values with their units in German", async () => {
    saveLanguage("de");
    saveNumberStyle("de");
    expect(await show(proposed)).toEqual([
      ["Hausgeld", "Neu: 285\u00a0€"],
      ["Provision", "Neu: 3,57\u00a0%"],
      ["Energiekennwert", "Neu: 1.000 kWh/m²·a"],
      ["Sanierungsjahr", "Neu: 1998"],
    ]);
  });
});
