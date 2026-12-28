/**
 * @vitest-environment jsdom
 */
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeskListing, Flood as Zone } from "../../web/src/api";
import { when } from "../../web/src/format";
import { t } from "../../web/src/i18n";
import { Flood } from "../../web/src/listing/Flood";
import { useFlood } from "../../web/src/useFlood";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const at = "2026-05-02T10:00:00.000Z";
const zone = (status: Zone["status"], likelihood: Zone["likelihood"] = null): Zone => ({
  status,
  likelihood,
  checkedAt: status === "none" || status === "mapped" ? at : null,
});

function row(flood: Zone | null, offer: "buy" | "rent" = "buy"): DeskListing {
  return { id: "a", flood, descriptionFindings: {}, listing: { offer, latitude: 51, longitude: 13 } } as unknown as DeskListing;
}

function render(node: React.ReactNode) {
  const host = document.createElement("div");
  root = createRoot(host);
  act(() => root!.render(node));
  return host;
}

describe("the flood line", () => {
  it.each([["off", row(zone("off"))], ["before an answer", row(null)]])("shows nothing when %s", (_name, shown) => {
    expect(render(<Flood row={shown} />).textContent).toBe("");
  });

  it.each(["high", "medium", "low"] as const)("names a %s likelihood, the source, the date and the insurance hint", (likelihood) => {
    const text = render(<Flood row={row(zone("mapped", likelihood))} />).textContent;
    expect(text).toContain(t(`flood.mapped.${likelihood}`));
    expect(text).toContain(t("flood.source", { date: when(at) }));
    expect(text).toContain(t("flood.insure"));
  });

  it("gives a tenant no advice about buying", () => {
    expect(render(<Flood row={row(zone("mapped", "high"), "rent")} />).textContent).not.toContain(t("flood.insure"));
  });

  it("says what no mapped zone leaves out", () => {
    const text = render(<Flood row={row(zone("none"))} />).textContent;
    expect(text).toContain(t("flood.none"));
    expect(text).toContain(t("flood.source", { date: when(at) }));
    expect(text).not.toContain(t("flood.insure"));
  });

  it.each(["needsExactPoint", "pending"] as const)("says %s", (status) => {
    expect(render(<Flood row={row(zone(status))} />).textContent).toBe(t("flood.title") + t(`flood.${status}`));
  });

  it("offers another try after a failure", async () => {
    const retry = vi.fn(async () => {});
    const host = render(<Flood row={row(zone("failed"))} onRetry={retry} />);
    expect(host.textContent).toContain(t("flood.failed"));
    await act(async () => {
      host.querySelector("button")!.click();
    });
    expect(retry).toHaveBeenCalled();
  });
});

describe("reading the flood zone", () => {
  async function watch(first: Zone | null, answers: Zone[]) {
    vi.useFakeTimers();
    const fetched = vi.fn(async () => new Response(JSON.stringify(row(answers.shift() ?? zone("pending")))));
    vi.stubGlobal("fetch", fetched);
    function Harness() {
      const [rows, setRows] = useState([row(first)]);
      useFlood(rows[0], "token", setRows);
      return <Flood row={rows[0]} />;
    }
    const host = render(<Harness />);
    const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    return { host, fetched, wait };
  }

  it("reads at once when a write answered without it", async () => {
    const { host, fetched, wait } = await watch(null, [zone("none")]);
    await wait(1);
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain(t("flood.none"));
  });

  it("asks once more after a pending answer, and no more", async () => {
    const { fetched, wait } = await watch(zone("pending"), [zone("pending")]);
    await wait(9000);
    expect(fetched).toHaveBeenCalledTimes(1);
    await wait(60_000);
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it("takes the flag and the calculator's fact along when the listing was not written since", async () => {
    vi.useFakeTimers();
    const written = (flags: { code: string }[], flood: string | null, value: Zone | null) =>
      ({ ...row(value), updatedAt: at, analysis: { flags }, analysisInputs: { market: { flood } } }) as unknown as DeskListing;
    const fresh = written([{ code: "flood_zone" }], "medium", zone("mapped", "medium"));
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(fresh))));
    let shown = written([], null, null);
    function Harness() {
      const [rows, setRows] = useState([shown]);
      shown = rows[0];
      useFlood(rows[0], "token", setRows);
      return null;
    }
    render(<Harness />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(1)));
    expect(shown.analysis.flags).toEqual([{ code: "flood_zone" }]);
    expect(shown.analysisInputs?.market.flood).toBe("medium");
  });
});
