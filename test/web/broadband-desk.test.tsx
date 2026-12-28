/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type { Broadband as Answer, DeskListing } from "../../web/src/api";
import { t } from "../../web/src/i18n";
import { Broadband } from "../../web/src/listing/Broadband";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

const unanswered = (status: Answer["status"]): Answer => ({ status, shares: null, dataDate: null, checkedAt: null });

function shown(broadband: Answer | null) {
  const host = document.createElement("div");
  root = createRoot(host);
  act(() => root!.render(<Broadband row={{ broadband } as DeskListing} />));
  return host.textContent;
}

describe("the Internet block", () => {
  it.each([null, unanswered("off"), unanswered("needsExactPoint")])("is absent for %o", (broadband) => {
    expect(shown(broadband)).toBe("");
  });

  it("says each share in words, with the limits and the source note", () => {
    const shares = { fibre: "over50", "1000": "over75", "200": "over95", "100": "over95", "50": "noHouseholds" } as const;
    const text = shown({ status: "ready", shares, dataDate: "06.2026", checkedAt: "2026-05-02T10:00:00.000Z" });
    expect(text).toContain(t("broadband.share.over50"));
    expect(text).toContain(t("broadband.share.over95"));
    expect(text).toContain(t("broadband.share.noHouseholds"));
    expect(text).toContain(t("broadband.limits"));
    expect(text).toContain("© BNetzA. Datenstand: 06.2026.");
  });

  it("says once that a cell has no households", () => {
    const none = "noHouseholds";
    const shares = { fibre: none, "1000": none, "200": none, "100": none, "50": none } as const;
    const text = shown({ status: "ready", shares, dataDate: "06.2026", checkedAt: null });
    expect(text).toContain(t("broadband.noHouseholds"));
    expect(text).not.toContain(t("broadband.speed.fibre"));
  });
});
