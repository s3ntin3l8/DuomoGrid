import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { duplicateDismissals, listings } from "../../src/db/schema.js";

describe("duplicate dismissals", () => {
  it("points both ids at a saved listing", () => {
    const keys = getTableConfig(duplicateDismissals).foreignKeys.map((key) => key.reference());

    expect(keys.map((key) => key.columns[0]!.name)).toEqual(["first_id", "second_id"]);
    expect(keys.map((key) => key.foreignTable)).toEqual([listings, listings]);
  });
});
