import fs from "node:fs";
import { describe, expect, it } from "vitest";

const css = fs.readFileSync("web/src/shortlist.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

describe("the shortlist's scrolling list column", () => {
  it("is positioned, so that the rows' .sr-only texts stay inside it", () => {
    const rules = [...css.matchAll(/\.sl-split \.sl-list\s*\{([^}]*)\}/g)].map((match) => match[1]!);
    const scrolling = rules.filter((body) => /overflow-y:\s*auto/.test(body));
    expect(scrolling).not.toHaveLength(0);
    for (const body of scrolling) expect(body).toMatch(/position:\s*relative/);
  });
});
