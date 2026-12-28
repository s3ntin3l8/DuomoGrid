/**
 * @vitest-environment jsdom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Settings } from "../../web/src/Settings";
import { startTheme } from "../../web/src/theme";
import { Toaster } from "../../web/src/ui/Toast";

let container: HTMLDivElement;
let view: Root;
let stop: () => void;

function open() {
  stop = startTheme();
  container = document.createElement("div");
  document.body.append(container);
  view = createRoot(container);
  act(() =>
    view.render(
      <>
        <Settings token="" session="proxy" onForgetToken={() => undefined} model={null} />
        <Toaster />
      </>,
    ),
  );
}

function close() {
  act(() => view.unmount());
  container.remove();
  stop();
}

const chip = (name: string) => [...container.querySelectorAll("button")].find((button) => button.textContent === name)!;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  open();
});
afterEach(close);

describe("Appearance in Settings", () => {
  it("sets the theme at once, stores it and keeps it after a reload", () => {
    expect(chip("System").getAttribute("aria-pressed")).toBe("true");

    act(() => chip("Dark").click());
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem("duomo.theme")).toBe("dark");
    expect(document.querySelector(".ui-toast")).toBeNull();

    close();
    document.documentElement.removeAttribute("data-theme");
    open();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(chip("Dark").getAttribute("aria-pressed")).toBe("true");
  });
});
