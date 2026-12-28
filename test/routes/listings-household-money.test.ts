import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { clearIngestTokenAfterEach } from "../helpers/ingest-token.js";

describe("net income and savings through the routes", () => {
  clearIngestTokenAfterEach();

  async function setUp() {
    process.env.INGEST_TOKEN = "test-token";
    const app = await buildApp();
    const headers = { authorization: "Bearer test-token" };
    const saved = (
      await app.inject({
        method: "POST",
        url: "/listings",
        headers,
        payload: {
          source: "immobilienscout24",
          sourceUrl: "https://www.immobilienscout24.de/expose/399",
          externalId: "399",
          title: "Flat",
          priceEur: 465000,
          livingAreaM2: 92,
          city: "Darmstadt",
          state: "HE",
          propertyType: "apartment",
          offer: "buy",
          condoFeeEur: 285,
          energyClass: "C",
        },
      })
    ).json();
    const assumptions = (await app.inject({ method: "GET", url: "/assumptions", headers })).json().assumptions;
    const put = (body: object) => app.inject({ method: "PUT", url: "/assumptions", headers, payload: { ...assumptions, ...body } });
    const read = async () => (await app.inject({ method: "GET", url: `/listings/${saved.id}`, headers })).json().analysis;
    const tool = async (name: string, args: object) => {
      const response = await app.inject({
        method: "POST",
        url: "/mcp",
        headers,
        payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
      });
      return response.json().result.content[0].text as string;
    };
    return { app, headers, id: saved.id as string, put, read, tool };
  }

  it("reaches the detail response and leaves the score alone", async () => {
    const { app, put, read } = await setUp();
    const before = await read();
    expect([before.incomeSharePercent, before.reserveAfterPurchaseEur]).toEqual([null, null]);

    expect((await put({ netIncomeEurMonth: 3000, savingsEur: 50000 })).statusCode).toBe(200);
    const after = await read();

    expect(after.incomeSharePercent).toBeCloseTo((after.monthlyTotal / 3000) * 100);
    expect(after.reserveAfterPurchaseEur).toBe(50000 - (after.cashToCloseEur - after.loanEur));
    expect([after.score, after.subscores]).toEqual([before.score, before.subscores]);
    await app.close();
  });

  it("is written over MCP and never read back there", async () => {
    const { app, headers, id, read, tool } = await setUp();

    const written = await tool("update_assumptions", { netIncomeEurMonth: 3217, savingsEur: 54321 });
    expect((await read()).incomeSharePercent).not.toBeNull();
    // Another change keeps them.
    const other = await tool("update_assumptions", { interestPercent: 4 });
    const stored = (await app.inject({ method: "GET", url: "/assumptions", headers })).json().assumptions;
    expect([stored.netIncomeEurMonth, stored.savingsEur]).toEqual([3217, 54321]);

    const answers = [
      written,
      other,
      await tool("get_assumptions", {}),
      await tool("get_listing", { id }),
      await tool("list_listings", {}),
      await tool("compare_listings", { ids: [id] }),
      await tool("simulate_analysis", { id }),
      await tool("update_listing", { id, notes: "seen" }),
    ];
    for (const answer of answers) {
      expect(answer).not.toMatch(/netIncome|savingsEur|3217|54321|income_share|reserve_negative/);
      expect(answer).not.toMatch(/"(incomeSharePercent|reserveAfterPurchaseEur)": ?\d/);
    }
    expect(await tool("update_assumptions", { netIncomeEurMonth: 0 })).toContain("net income must be above 0");
    expect(await tool("update_assumptions", { savingsEur: -5 })).toContain("savings must be above 0");
    await app.close();
  });
});
