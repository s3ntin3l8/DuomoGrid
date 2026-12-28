import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { aiConversations, aiMessages, people } from "../../src/db/schema.js";

describe("the conversation tables", () => {
  it("tie a conversation to its person and a message to its conversation", () => {
    const targets = [aiConversations, aiMessages].map((table) =>
      getTableConfig(table).foreignKeys.map((key) => key.reference().foreignTable),
    );
    expect(targets).toEqual([[people], [aiConversations]]);
  });
});
