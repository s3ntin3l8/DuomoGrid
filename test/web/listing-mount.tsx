import { vi } from "vitest";
import { ListingPage, type ListingPageProps } from "../../web/src/listing/ListingPage";
import type { DeskListing } from "../../web/src/api";

export const TABS = ["overview", "costs", "property", "text", "questions", "visit", "location", "value", "history"] as const;

export function pageProps(row: DeskListing): ListingPageProps {
  return {
    row, states: [], onTab: vi.fn(), onBack: vi.fn(), onStatus: vi.fn(), onNotes: vi.fn(), onCorrect: vi.fn(async () => {}),
    onRemove: vi.fn(async () => {}), onSetPoint: vi.fn(async () => {}), onClearPoint: vi.fn(), onAsk: vi.fn(),
    landPending: false, landMiss: false,
  };
}

/** One page per tab, for a test that asks what the listing shows anywhere. The map tab is left out: jsdom cannot draw it. */
export function EveryTab(props: Partial<ListingPageProps> & { row: DeskListing }) {
  return (
    <>
      {TABS.filter((tab) => tab !== "visit" && tab !== "location").map((tab) => (
        <ListingPage key={tab} {...pageProps(props.row)} {...props} tab={tab} />
      ))}
    </>
  );
}
