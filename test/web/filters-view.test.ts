/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { DeskListing, ReactionValue } from "../../web/src/api";
import {
  activeCount,
  applyFilters,
  clearFilters,
  DEFAULT_FILTERS,
  loadFilters,
  revealing,
  saveFilters,
  shownView,
  unknownCount,
  VIEWS,
  type ListFilters,
  type View,
  type Voters,
} from "../../web/src/filters";

function row(id: string, ratings: Partial<Record<"ann" | "ben" | "cat", ReactionValue>> = {}, score: number | null = 50): DeskListing {
  return {
    id,
    status: "open",
    notes: "",
    reactions: Object.entries(ratings).map(([personId, value]) => ({ personId, value, updatedAt: "2026-01-01T00:00:00.000Z" })),
    listing: { title: `Home ${id}`, offer: "buy", propertyType: "apartment", city: "Leipzig", livingAreaM2: null },
    analysis: { score },
  } as unknown as DeskListing;
}

const ROWS = [
  row("none"),
  row("mine", { ann: "like" }),
  row("theirs", { ben: "like" }),
  row("both", { ann: "like", ben: "like" }),
  row("split", { ann: "like", ben: "no" }),
  row("maybe", { ann: "unsure", ben: "like" }),
  row("myNo", { ann: "no" }),
  row("theirNo", { ben: "no" }),
];

const TWO: Voters = { people: ["ann", "ben"], me: "ann" };
const filters = (view: View, over: Partial<ListFilters> = {}): ListFilters => ({ ...DEFAULT_FILTERS, status: "all", view, ...over });
const ids = (view: View, voters: Voters | null = TWO, rows = ROWS) => applyFilters(rows, filters(view), [], voters).map((item) => item.id).sort();
const all = ROWS.map((item) => item.id).sort();

beforeEach(() => localStorage.clear());

describe("the Our view filter with two people", () => {
  it.each<[View, string[]]>([
    ["any", all],
    ["bothLike", ["both"]],
    ["disagree", ["split"]],
    ["waitingMe", ["none", "theirNo", "theirs"]],
    ["waitingOther", ["mine", "myNo"]],
    ["saidNo", ["myNo", "split", "theirNo"]],
  ])("%s", (view, expected) => {
    expect(ids(view)).toEqual(expected);
  });
});

describe("the Our view filter with other households", () => {
  it("shows the likes of the only person", () => {
    const alone: Voters = { people: ["ann"], me: "ann" };
    const rows = [row("yes", { ann: "like" }), row("no", { ann: "no" }), row("unrated")];
    expect(ids("bothLike", alone, rows)).toEqual(["yes"]);
    expect(ids("waitingOther", alone, rows)).toEqual([]);
  });

  it("matches nothing for Both like without people", () => {
    expect(ids("bothLike", { people: [], me: null })).toEqual([]);
  });

  it("needs every one of three people", () => {
    const three: Voters = { people: ["ann", "ben", "cat"], me: "ann" };
    const rows = [row("two", { ann: "like", ben: "like" }), row("three", { ann: "like", ben: "like", cat: "like" })];
    expect(ids("bothLike", three, rows)).toEqual(["three"]);
    expect(ids("waitingOther", three, rows)).toEqual(["two"]);
  });
});

describe("a choice that is not possible", () => {
  it("falls back to Any while nobody is chosen, and counts no filter", () => {
    const nobody: Voters = { people: ["ann", "ben"], me: null };
    for (const view of ["waitingMe", "waitingOther"] as const) {
      expect(shownView(view, nobody)).toBe("any");
      expect(ids(view, nobody)).toEqual(all);
      expect(activeCount(filters(view), nobody)).toBe(0);
    }
    expect(shownView("bothLike", nobody)).toBe("bothLike");
  });

  it("does not hide anything before the household is read", () => {
    for (const view of ["bothLike", "waitingMe", "waitingOther"] as const) expect(ids(view, null)).toEqual(all);
    expect(ids("saidNo", null)).toEqual(["myNo", "split", "theirNo"]);
  });
});

describe("the Our view filter among the others", () => {
  it("is counted, cleared and kept on the device", () => {
    expect(activeCount(filters("saidNo"), TWO)).toBe(1);
    expect(clearFilters(filters("saidNo")).view).toBe("any");
    for (const view of VIEWS) {
      saveFilters(filters(view));
      expect(loadFilters().view).toBe(view);
    }
    localStorage.setItem("duomo.filters", JSON.stringify({ view: "loved" }));
    expect(loadFilters().view).toBe("any");
  });

  it("does not count a row it hides as unknown", () => {
    const bounded = filters("bothLike", { living: { min: 10, max: null } });
    expect(unknownCount([row("mine", { ann: "like" })], bounded, TWO)).toBe(0);
  });

  it("is widened only when it keeps a row off the map", () => {
    const [both, split] = [ROWS.find((item) => item.id === "both")!, ROWS.find((item) => item.id === "split")!];
    const chosen = filters("bothLike", { search: "home" });
    expect(revealing(both, chosen, TWO)).toEqual(chosen);
    expect(revealing(split, chosen, TWO)).toEqual({ ...chosen, view: "any" });
  });
});

describe("Most liked", () => {
  it("orders by likes less noes, then by score with unscored rentals last", () => {
    const rows = [
      row("rental", { ann: "like" }, null),
      row("low", { ann: "like" }, 10),
      row("split", { ann: "like", ben: "no" }, 90),
      row("unrated", {}, 80),
      row("disliked", { ben: "no" }, 99),
      row("both", { ann: "like", ben: "like" }, 20),
      row("high", { ben: "like" }, 70),
    ];
    const sorted = applyFilters(rows, filters("any", { sort: "liked" }), [], TWO).map((item) => item.id);
    expect(sorted).toEqual(["both", "high", "low", "rental", "split", "unrated", "disliked"]);
  });
});
