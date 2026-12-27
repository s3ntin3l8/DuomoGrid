/**
 * @vitest-environment jsdom
 */
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeskListing, Heritage as Answer } from "../../web/src/api";
import { when } from "../../web/src/format";
import { t } from "../../web/src/i18n";
import { Heritage } from "../../web/src/listing/Heritage";
import { useHeritage } from "../../web/src/useHeritage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const at = "2026-05-02T10:00:00.000Z";
const answer = (status: Answer["status"], items: Answer["items"] = []): Answer => ({
  status,
  items,
  checkedAt: status === "ready" ? at : null,
});

function row(heritage: Answer | null): DeskListing {
  return { id: "a", heritage, descriptionFindings: {}, listing: { offer: "buy", latitude: 48, longitude: 11 } } as unknown as DeskListing;
}

function render(node: React.ReactNode) {
  const host = document.createElement("div");
  root = createRoot(host);
  act(() => root!.render(node));
  return host;
}

describe("the heritage block", () => {
  it.each([
    ["off", row(answer("off"))],
    ["outside Bavaria", row(answer("notCovered"))],
    ["before an answer", row(null)],
  ])("shows nothing when %s", (_name, shown) => {
    expect(render(<Heritage row={shown} />).textContent).toBe("");
  });

  it("names every find with its file number, the source and the date", () => {
    const found = answer("ready", [
      { kind: "building", id: "D-1", name: "Demo House", address: "Demoplatz 1" },
      { kind: "group", id: "E-1", name: "Demo Altstadt", address: null },
      { kind: "site", id: "D-2", name: null, address: null },
    ]);
    const text = render(<Heritage row={row(found)} />).textContent;
    for (const kind of ["building", "group", "site"] as const) {
      expect(text).toContain(t(`heritage.${kind}`));
      expect(text).toContain(t(`heritage.${kind}.note`));
    }
    expect(text).toContain("Demo House, Demoplatz 1");
    expect(text).toContain("Demo Altstadt");
    for (const id of ["D-1", "E-1", "D-2"]) expect(text).toContain(t("heritage.number", { id }));
    expect(text).toContain(t("heritage.source", { date: when(at) }));
    expect(text).not.toContain(t("heritage.none"));
  });

  it("says what an empty answer leaves open", () => {
    const text = render(<Heritage row={row(answer("ready"))} />).textContent;
    expect(text).toContain(t("heritage.none"));
    expect(text).toContain(t("heritage.source", { date: when(at) }));
  });

  it.each(["needsExactPoint", "pending"] as const)("says %s", (status) => {
    expect(render(<Heritage row={row(answer(status))} />).textContent).toBe(t("heritage.title") + t(`heritage.${status}`));
  });

  it("offers another try after a failure", async () => {
    const retry = vi.fn(async () => {});
    const host = render(<Heritage row={row(answer("failed"))} onRetry={retry} />);
    await act(async () => {
      host.querySelector("button")!.click();
    });
    expect(retry).toHaveBeenCalled();
  });

  it("asks once more after a pending answer, and no more", async () => {
    vi.useFakeTimers();
    const fetched = vi.fn(async () => new Response(JSON.stringify(row(answer("pending")))));
    vi.stubGlobal("fetch", fetched);
    function Harness() {
      const [rows, setRows] = useState([row(answer("pending"))]);
      useHeritage(rows[0], "token", setRows);
      return <Heritage row={rows[0]} />;
    }
    render(<Harness />);
    const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    await wait(9000);
    await wait(60_000);
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});
