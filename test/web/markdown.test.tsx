/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { Markdown } from "../../web/src/markdown";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function render(text: string): HTMLElement {
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(<Markdown text={text} />));
  return host.querySelector<HTMLElement>(".md")!;
}

describe("the answer's Markdown", () => {
  it("shows paragraphs, emphasis, code and headings", () => {
    const md = render("## Costs\n\nThe flat is **1,610 €** a *month*, see `monthlyTotal`.\nA second line, _really_.");
    expect(md.querySelector("p strong")?.textContent).toBe("Costs");
    expect([...md.querySelectorAll("strong")].map((node) => node.textContent)).toEqual(["Costs", "1,610 €"]);
    expect([...md.querySelectorAll("em")].map((node) => node.textContent)).toEqual(["month", "really"]);
    expect(md.querySelector("code")?.textContent).toBe("monthlyTotal");
    expect(md.textContent).not.toContain("**");
  });

  it("shows bulleted and numbered lists, with bold nested in an item", () => {
    const md = render("Two:\n- **Roof**, *then* heating\n  - the **old _gas_ boiler**\n\n- Cellar\n\n3. three\n4. four");
    expect(md.querySelectorAll(":scope > ul > li")).toHaveLength(2);
    expect(md.querySelector("ul ul li strong em")?.textContent).toBe("gas");
    expect(md.querySelector("li strong")?.textContent).toBe("Roof");
    expect(md.querySelector("ol")?.getAttribute("start")).toBe("3");
    expect(md.querySelectorAll("ol li")).toHaveLength(2);
  });

  it("does not turn a year that ends a sentence into a list", () => {
    expect(render("It was built in\n1986. A good year.").querySelector("ol")).toBeNull();
  });

  it.each(["an **unclosed bold", "2 * 3 * 4", "snake_case_name", "a lonely `tick"])("leaves %s as written", (text) => {
    const md = render(text);
    expect(md.textContent).toBe(text);
    expect(md.querySelector("strong, em, code")).toBeNull();
  });

  it.each([
    "<img src=x onerror=alert(1)>",
    "<script>alert(1)</script>",
    "[text](javascript:alert(1))",
    "![photo](https://example.org/a.png)",
    "<a href=\"https://example.org\">x</a> https://example.org",
    "| a | **b** |\n|---|---|\n| 1 | 2 |",
    "```\n**not bold**\n```",
  ])("keeps %s as plain text", (text) => {
    const md = render(text);
    expect(md.textContent).toBe(text);
    expect(md.querySelector("a, img, script, table, strong")).toBeNull();
  });
});
