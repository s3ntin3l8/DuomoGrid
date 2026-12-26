import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { comments, listings, people, reactions } from "../../src/db/schema.js";

const targets = (table: typeof reactions | typeof comments) =>
  getTableConfig(table).foreignKeys.map((key) => {
    const { columns, foreignColumns } = key.reference();
    return [columns[0], foreignColumns[0]];
  });

describe("reaction and comment tables", () => {
  it("point at the listing and the person", () => {
    for (const table of [reactions, comments]) {
      expect(targets(table)).toEqual([
        [table.listingId, listings.id],
        [table.personId, people.id],
      ]);
    }
  });

  it("allows one rating per person and listing", () => {
    const [key] = getTableConfig(reactions).primaryKeys;
    expect(key?.columns).toEqual([reactions.listingId, reactions.personId]);
  });
});
