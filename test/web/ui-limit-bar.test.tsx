/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it } from "vitest";
import { saveLanguage } from "../../web/src/i18n";
import { LimitBar } from "../../web/src/ui/LimitBar";
import { mount } from "./ui-mount";

const euro = (value: number) => `€${value}`;

async function render(loan: number | null, running: number | null, limit: number | null) {
  const host = await mount(
    <LimitBar
      first={{ label: "Loan", value: loan }}
      second={{ label: "running costs", value: running }}
      limit={limit}
      format={euro}
    />,
  );
  return { host, text: host.querySelector(".ui-limit-text")!.textContent };
}

describe("LimitBar", () => {
  afterEach(() => saveLanguage("en"));

  it("says its figures in German", async () => {
    saveLanguage("de");
    const { text } = await render(900, null, 1500);
    expect(text).toBe("Loan €900, running costs keine Angabe, bisher bekannt €900, Limit €1500");
  });

  it("exposes its figures as text and hides the drawing from readers", async () => {
    const { host, text } = await render(900, 300, 1500);
    expect(text).toBe("Loan €900, running costs €300, total €1200, limit €1500, €300 under the limit");
    expect(host.querySelector(".ui-limit-bar")!.getAttribute("aria-hidden")).toBe("true");
    expect(host.querySelector<HTMLElement>(".ui-limit-first")!.style.width).toBe("60%");
  });

  it("says how far it is over", async () => {
    const { text } = await render(1200, 500, 1500);
    expect(text).toContain("€200 over the limit");
  });

  it("never counts an unknown part as 0 or calls the limit kept", async () => {
    const { host, text } = await render(900, null, 1500);
    expect(text).toBe("Loan €900, running costs not stated, known so far €900, limit €1500");
    expect(host.querySelector(".ui-limit-second")).toBeNull();
  });

  it("gives no sum and no limit line when nothing is known", async () => {
    const { host, text } = await render(null, null, null);
    expect(text).toBe("Loan not stated, running costs not stated");
    expect(host.querySelector(".ui-limit-line")).toBeNull();
  });
});
