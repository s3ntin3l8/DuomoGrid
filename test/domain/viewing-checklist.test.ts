import { describe, expect, it } from "vitest";
import {
  checklistQuestions,
  isChecklistKey,
  mergeChecklist,
  readChecklistChange,
  type ChecklistRow,
} from "../../src/domain/viewing-checklist.js";

const keys = (offer: "buy" | "rent", propertyType: "apartment" | "house" | "multi" | "land" | "other", facts: string[] = []) =>
  checklistQuestions({ offer, propertyType }, facts).map((question) => question.key);

const groups = (list: string[]) => [...new Set(list.map((key) => key.split(".")[0]))];

const answer = (key: string | null, over: Partial<ChecklistRow> = {}): ChecklistRow => ({
  id: `id-${key}`, key, text: null, state: "ok", note: "", updatedAt: "2027-01-01T00:00:00.000Z", ...over,
});

describe("checklist questions", () => {
  it("asks the common questions and those of the property type", () => {
    expect(groups(keys("buy", "apartment"))).toEqual(["all", "apartment"]);
    expect(groups(keys("buy", "house"))).toEqual(["all", "house"]);
    expect(keys("buy", "multi")).toEqual(keys("buy", "house"));
    expect(groups(keys("buy", "land"))).toEqual(["all", "land"]);
    expect(groups(keys("buy", "other"))).toEqual(["all"]);
    expect(groups(keys("rent", "apartment"))).toEqual(["all", "rental"]);
    expect(keys("buy", "apartment")).toHaveLength(10);
    expect(keys("buy", "house")).toHaveLength(13);
    expect(keys("buy", "land")).toHaveLength(12);
    expect(keys("rent", "house")).toHaveLength(11);
  });

  it("appends the missing facts without repeating a topic", () => {
    const facts = [
      "energy_certificate", "energy_certificate", "heating_age", "weg_reserve_and_minutes", "special_levy",
      "refurbishment_history", "warm_rent_breakdown", "rent_contract_type", "viewing_and_documents", "unheard_of",
    ];
    const missing = (offer: "buy" | "rent", type: "apartment" | "house") =>
      keys(offer, type, facts).filter((key) => key.startsWith("missing."));
    expect(missing("buy", "apartment")).toEqual([
      "missing.energy_certificate", "missing.heating_age", "missing.refurbishment_history",
      "missing.warm_rent_breakdown", "missing.rent_contract_type",
    ]);
    expect(missing("buy", "house")).toEqual([
      "missing.energy_certificate", "missing.weg_reserve_and_minutes", "missing.special_levy",
      "missing.warm_rent_breakdown", "missing.rent_contract_type",
    ]);
    expect(missing("rent", "apartment")).not.toContain("missing.warm_rent_breakdown");
    expect(missing("rent", "apartment")).not.toContain("missing.rent_contract_type");
  });
});

describe("merged checklist", () => {
  it("keeps an answered question after the type changed and drops an untouched one", () => {
    const rows = [
      answer("apartment.reserve", { state: "problem", note: "Only 4,000 EUR" }),
      answer("apartment.levies", { state: "open" }),
      answer("apartment.shared", { state: "open", note: "Ask again" }),
      answer("missing.energy_certificate"),
      answer(null, { id: "own-1", text: "Measure the hall", state: "open" }),
    ];
    const items = mergeChecklist(checklistQuestions({ offer: "buy", propertyType: "house" }, []), rows);
    const kept = items.filter((item) => item.group !== "all" && item.group !== "house");
    expect(kept.map((item) => [item.key, item.group, item.state])).toEqual([
      ["apartment.reserve", "apartment", "problem"],
      ["apartment.shared", "apartment", "open"],
      ["missing.energy_certificate", "missing", "ok"],
      [null, "own", "open"],
    ]);
    expect(kept[0]).toMatchObject({ text: "Maintenance reserve", note: "Only 4,000 EUR" });
  });

  it("puts an answer on its question", () => {
    const items = mergeChecklist(checklistQuestions({ offer: "buy", propertyType: "house" }, []), [answer("house.roof")]);
    expect(items.filter((item) => item.key === "house.roof")).toEqual([
      expect.objectContaining({ state: "ok", id: "id-house.roof", text: "Roof" }),
    ]);
    expect(items.find((item) => item.key === "house.windows")).toMatchObject({ id: null, state: "open", updatedAt: null });
  });
});

describe("stored rows", () => {
  it("still shows one with an unknown key, state or no text", () => {
    const [unknown, own] = mergeChecklist([], [answer("old.question", { state: "maybe", note: "Kept" }), answer(null)]);
    expect(unknown).toMatchObject({ group: "missing", text: "old.question", state: "open", note: "Kept" });
    expect(own).toMatchObject({ group: "own", text: "" });
  });
});

describe("request body", () => {
  it("knows its keys and refuses what it cannot store", () => {
    expect(isChecklistKey("house.roof")).toBe(true);
    expect(isChecklistKey("missing.energy_certificate")).toBe(true);
    expect(isChecklistKey("house.pool")).toBe(false);
    for (const body of [null, [], {}, { state: "maybe" }, { note: 5 }, { text: 5 }, { note: "x".repeat(501) }, { text: "New" }]) {
      expect(readChecklistChange(body, false).ok, JSON.stringify(body)).toBe(false);
    }
    expect(readChecklistChange({ text: "  " }, true).ok).toBe(false);
    expect(readChecklistChange({ text: "x".repeat(201) }, true).ok).toBe(false);
    expect(readChecklistChange({ text: " Hall ", note: "x".repeat(500) }, true)).toMatchObject({ change: { text: "Hall" } });
  });
});
