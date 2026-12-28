import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { settings } from "../../src/db/schema.js";

const headers = { authorization: "Bearer test-token" };

describe("a second loan through the routes", () => {
  it("is saved with the assumptions, read into a listing and set over MCP", async () => {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    app.db.delete(settings).where(eq(settings.key, "assumptions")).run();
    try {
      const saved = await app.inject({
        method: "POST",
        url: "/listings",
        headers,
        payload: { title: "Flat", offer: "buy", priceEur: 400000, livingAreaM2: 80, city: "Frankfurt", state: "HE", propertyType: "apartment", hausgeldEur: 300 },
      });
      const id = saved.json().id as string;
      const read = async () => (await app.inject({ method: "GET", url: `/listings/${id}`, headers })).json().analysis;
      const before = await read();
      expect(before.secondLoan).toBeNull();

      const put = await app.inject({ method: "PUT", url: "/assumptions", headers, payload: { secondLoanEur: 100000, secondLoanTermYears: 30, secondLoanLabel: "KfW 300" } });
      expect(put.json().assumptions).toMatchObject({ secondLoanEur: 100000, secondLoanInterestPercent: 2, secondLoanTermYears: 30, secondLoanLabel: "KfW 300" });
      const after = await read();
      expect(after.secondLoan).toMatchObject({ loanEur: 100000, interestPercent: 2, termYears: 30 });
      expect(after.loanEur).toBe(before.loanEur);
      expect(after.monthlyDebt).toBeLessThan(before.monthlyDebt);

      const call = async (name: string, args: Record<string, unknown>) => {
        const res = await app.inject({ method: "POST", url: "/mcp", headers, payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } } });
        return JSON.parse(res.json().result.content[0].text as string);
      };
      const simulated = await call("simulate_analysis", { id, secondLoanEur: null });
      expect(simulated.simulated.monthlyDebt).toBe(before.monthlyDebt);
      const other = await call("simulate_analysis", { id, secondLoanInterestPercent: 0, secondLoanTermYears: 10, secondLoanLabel: "Family" });
      expect(other.simulated.monthlyDebt).not.toBe(after.monthlyDebt);
      expect(await call("update_assumptions", { secondLoanEur: -5 })).toHaveProperty("error");
      const updated = await call("update_assumptions", { secondLoanInterestPercent: 1, secondLoanTermYears: 10 });
      expect(updated.assumptions).toMatchObject({ secondLoanEur: 100000, secondLoanInterestPercent: 1, secondLoanTermYears: 10, secondLoanLabel: "KfW 300" });
    } finally {
      await app.close();
    }
  });
});
