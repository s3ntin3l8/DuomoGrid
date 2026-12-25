/**
 * @vitest-environment jsdom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Toaster } from "../../web/src/ui/Toast";
import { useAutoSave } from "../../web/src/ui/useAutoSave";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
/** Every request made, answered by hand. */
let requests: { value: string; ok: () => void; fail: () => void }[];
let change: (next: string) => void;

const save = (value: string) =>
  new Promise<void>((resolve, reject) => {
    requests.push({ value, ok: () => resolve(), fail: () => reject(new Error("offline")) });
  });

function Control({ canUndo }: { canUndo?: () => boolean }) {
  const status = useAutoSave({ value: "open", save, canUndo });
  change = status.change;
  return <output>{status.value}</output>;
}

const shown = () => host.querySelector("output")!.textContent;
const toast = () => host.querySelector(".ui-toast");
const toasted = () => toast()?.querySelector(".ui-toast-text")?.textContent ?? null;
const press = (name: string) =>
  act(async () => {
    const button = [...host.querySelectorAll("button")].find((found) => found.textContent === name);
    if (!button) throw new Error(`No button "${name}"`);
    button.click();
  });
const run = (step: () => void) => act(async () => step());
const sent = () => requests.map((request) => request.value);

async function mount(canUndo?: () => boolean) {
  await run(() =>
    root.render(
      <>
        <Control canUndo={canUndo} />
        <Toaster />
      </>,
    ),
  );
}

beforeEach(() => {
  requests = [];
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("useAutoSave", () => {
  it("shows a change at once and toasts after the request, and Undo sends the previous value", async () => {
    await mount();
    await run(() => change("visit"));
    expect(shown()).toBe("visit");
    expect(sent()).toEqual(["visit"]);
    expect(toast()).toBeNull();

    await run(() => requests[0]!.ok());
    expect(toasted()).toBe("Saved");

    await press("Undo");
    expect(shown()).toBe("open");
    expect(sent()).toEqual(["visit", "open"]);
  });

  it("sends nothing when the value does not change", async () => {
    await mount();
    await run(() => change("open"));
    expect(sent()).toEqual([]);
  });

  it("goes back to the server's value on failure, and Retry sends the attempted one", async () => {
    await mount();
    await run(() => change("visit"));
    await run(() => requests[0]!.fail());
    expect(shown()).toBe("open");
    expect(toasted()).toBe("Could not save");

    await press("Retry");
    expect(shown()).toBe("visit");
    expect(sent()).toEqual(["visit", "visit"]);
  });

  it("sends overlapping changes in order and toasts once", async () => {
    await mount();
    await run(() => change("visit"));
    await run(() => change("offer"));
    expect(shown()).toBe("offer");
    expect(sent()).toEqual(["visit"]);

    await run(() => requests[0]!.ok());
    expect(toast()).toBeNull();
    expect(shown()).toBe("offer");
    expect(sent()).toEqual(["visit", "offer"]);

    await run(() => requests[1]!.ok());
    expect(host.querySelectorAll(".ui-toast")).toHaveLength(1);
    await press("Undo");
    expect(sent()).toEqual(["visit", "offer", "visit"]);
  });

  it("does not let an older failure replace a newer value", async () => {
    await mount();
    await run(() => change("visit"));
    await run(() => change("offer"));
    await run(() => requests[0]!.fail());
    expect(shown()).toBe("offer");
    expect(toast()).toBeNull();

    await run(() => requests[1]!.ok());
    expect(shown()).toBe("offer");
    expect(toasted()).toBe("Saved");
  });

  it("shows what an earlier save left on the server when the newest fails", async () => {
    await mount();
    await run(() => change("visit"));
    await run(() => change("offer"));
    await run(() => requests[0]!.ok());
    await run(() => requests[1]!.fail());
    expect(shown()).toBe("visit");
  });

  it("offers no Undo for a change that cannot be taken back", async () => {
    await mount(() => false);
    await run(() => change("visit"));
    await run(() => requests[0]!.ok());
    expect(toasted()).toBe("Saved");
    expect(toast()!.querySelector("button")).toBeNull();
  });
});
