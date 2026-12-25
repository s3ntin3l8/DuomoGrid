/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Toaster, useSaveToast } from "../../web/src/ui/Toast";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const toast = useSaveToast();

const toasts = () => host.querySelectorAll(".ui-toast");
const run = (step: () => void) => act(() => step());
const wait = (ms: number) => run(() => void vi.advanceTimersByTime(ms));
/** React reads pointerenter and focus from the events that bubble. */
const send = (type: string) => run(() => void toasts()[0]!.querySelector("button")!.dispatchEvent(new MouseEvent(type, { bubbles: true })));

beforeEach(() => {
  vi.useFakeTimers();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  run(() => root.render(<Toaster />));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("the toast", () => {
  it("is one at a time: a new one replaces the old one", () => {
    run(() => toast.saved());
    run(() => toast.done({ key: "toast.removed" }));
    expect(toasts()).toHaveLength(1);
    expect(toasts()[0]!.textContent).toContain("Listing removed");
  });

  it("leaves after 4 seconds on success, from a polite region", () => {
    run(() => toast.saved());
    expect(host.querySelector('[aria-live="polite"] .ui-toast')).not.toBeNull();
    wait(3999);
    expect(toasts()).toHaveLength(1);
    wait(1);
    expect(toasts()).toHaveLength(0);
  });

  it("leaves after 8 seconds on failure, from an assertive region", () => {
    run(() => toast.failed());
    expect(host.querySelector('[aria-live="assertive"] .ui-toast')).not.toBeNull();
    expect(host.querySelector('[aria-live="polite"] .ui-toast')).toBeNull();
    wait(7999);
    expect(toasts()).toHaveLength(1);
    wait(1);
    expect(toasts()).toHaveLength(0);
  });

  it.each([
    ["the pointer", "pointerover", "pointerout"],
    ["the focus", "focusin", "focusout"],
  ])("stops its timer while %s is on it", (_name, enter, leave) => {
    run(() => toast.saved({ undo: () => {} }));
    wait(3000);
    send(enter);
    wait(60_000);
    expect(toasts()).toHaveLength(1);
    send(leave);
    wait(999);
    expect(toasts()).toHaveLength(1);
    wait(1);
    expect(toasts()).toHaveLength(0);
  });

  it("runs its action once from a real button and goes", () => {
    const retry = vi.fn();
    run(() => toast.failed({ retry }));
    const button = toasts()[0]!.querySelector("button")!;
    expect(button.type).toBe("button");
    expect(button.textContent).toBe("Retry");
    run(() => button.click());
    expect(retry).toHaveBeenCalledOnce();
    expect(toasts()).toHaveLength(0);
  });
});
