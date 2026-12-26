/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { failed, LoadState, type Load } from "../../web/src/ui/LoadState";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const retry = vi.fn();

const show = (load: Load) =>
  act(() =>
    root.render(
      <LoadState load={load} title="The listings did not load" onRetry={retry} placeholder={<span className="skeleton" />}>
        <p>The rows</p>
      </LoadState>,
    ),
  );
const pending: Load = { pending: true, loaded: false, failure: null };

beforeEach(() => {
  vi.useFakeTimers();
  retry.mockClear();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("LoadState", () => {
  it("shows no placeholder before 150 ms and placeholders after", () => {
    show(pending);
    act(() => void vi.advanceTimersByTime(149));
    expect(host.querySelector(".skeleton")).toBeNull();
    expect(host.firstElementChild!.getAttribute("aria-busy")).toBe("true");
    act(() => void vi.advanceTimersByTime(1));
    expect(host.querySelector(".skeleton")).not.toBeNull();
  });

  it("shows a card for a failure, and Try again repeats the request", () => {
    show({ pending: false, loaded: false, failure: failed(new TypeError("Failed to fetch")) });
    expect(host.textContent).toContain("The listings did not load");
    expect(host.textContent).toContain("What you saved is safe.");
    expect(host.textContent).toContain("The server did not answer.");
    expect(host.textContent).toMatch(/Tried \d\d:\d\d/);
    act(() => host.querySelector("button")!.click());
    expect(retry).toHaveBeenCalledTimes(1);
    expect(host.firstElementChild!.getAttribute("aria-busy")).toBe("false");
  });

  it("keeps the data on screen through a reload, and through one that fails", () => {
    show({ pending: false, loaded: true, failure: null });
    show({ pending: true, loaded: true, failure: null });
    act(() => void vi.advanceTimersByTime(1000));
    expect(host.textContent).toBe("The rows");
    expect(host.querySelector(".skeleton")).toBeNull();
    show({ pending: false, loaded: true, failure: failed(new Error("boom")) });
    expect(host.textContent).toBe("The rows");
  });

  it("announces a failure once", () => {
    const failure = failed(new Error("boom"));
    show({ pending: false, loaded: false, failure });
    const alert = host.querySelector('[role="alert"]');
    show({ pending: false, loaded: false, failure });
    // The same element stays, so it is not read out again.
    expect(host.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(host.querySelector('[role="alert"]')).toBe(alert);
  });
});
