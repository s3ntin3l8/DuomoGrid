import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { describe, expect, it } from "vitest";

describe("the conversations migration", () => {
  it("runs on a database with existing data", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vitest-migration-"));
    const sqlite = new Database(path.join(dir, "app.db"));
    try {
      // The migrations as they were before this one.
      const before = path.join(dir, "drizzle");
      fs.cpSync("drizzle", before, { recursive: true });
      const journalFile = path.join(before, "meta", "_journal.json");
      const journal = JSON.parse(fs.readFileSync(journalFile, "utf8")) as { entries: { tag: string }[] };
      const at = journal.entries.findIndex((entry) => entry.tag.startsWith("0033_"));
      fs.writeFileSync(journalFile, JSON.stringify({ ...journal, entries: journal.entries.slice(0, at) }));

      const db = drizzle(sqlite);
      migrate(db, { migrationsFolder: before });
      sqlite.prepare("INSERT INTO people (id, name, created_at) VALUES ('p', 'Ada', '2026-01-01')").run();
      migrate(db, { migrationsFolder: path.resolve("drizzle") });

      expect(sqlite.prepare("SELECT name FROM people").all()).toEqual([{ name: "Ada" }]);
      expect(sqlite.prepare("SELECT count(*) AS n FROM ai_conversations, ai_messages").get()).toEqual({ n: 0 });
    } finally {
      sqlite.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
