/**
 * @vitest-environment jsdom
 */
import { useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeInAddress, openInAddress, useBackToClose } from "../../web/src/ui/backToClose";
import { Dialog } from "../../web/src/ui/Dialog";
import { mount, press, step } from "./ui-mount";

const ADDRESS = "#/listing/a/costs";

/** A panel and a dialog that lies over it, both open or closed from outside as well. */
let set: { panel: (open: boolean) => void; dialog: (open: boolean) => void };
let shown: { panel: boolean; dialog: boolean };
let refuse = false;

function Two() {
  const [panel, setPanel] = useState(false);
  const [dialog, setDialog] = useState(false);
  set = { panel: setPanel, dialog: setDialog };
  shown = { panel, dialog };
  useBackToClose(panel, () => setPanel(false));
  useBackToClose(dialog, () => (refuse ? undefined : setDialog(false)));
  return null;
}

/** jsdom traverses a task later, and one traversal may lead to another. */
const rest = () => step(() => {});
const run = async (change: () => void) => {
  await step(change);
  await rest();
};
const back = () => run(() => window.history.back());
const depth = () => (window.history.state as { duomoDepth?: number } | null)?.duomoDepth ?? 0;

beforeEach(async () => {
  refuse = false;
  window.history.pushState(null, "", ADDRESS);
  await mount(<Two />);
});

// Nothing may be on its way back when the next test sets its address.
afterEach(async () => {
  vi.restoreAllMocks();
  refuse = false;
  await run(() => {
    set.panel(false);
    set.dialog(false);
  });
});

describe("back closes the top overlay", () => {
  it("pushes one entry at the same address, and back closes without changing the route", async () => {
    const pushes = vi.spyOn(window.history, "pushState");
    await run(() => set.panel(true));
    expect(pushes).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe(ADDRESS);
    expect(depth()).toBe(1);
    await back();
    expect(shown.panel).toBe(false);
    expect(window.location.hash).toBe(ADDRESS);
    expect(depth()).toBe(0);
  });

  it("takes its entry back when it is closed another way", async () => {
    const pushes = vi.spyOn(window.history, "pushState");
    const gone = vi.spyOn(window.history, "go");
    await run(() => set.panel(true));
    await run(() => set.panel(false));
    expect(pushes).toHaveBeenCalledTimes(1);
    expect(gone).toHaveBeenCalledExactlyOnceWith(-1);
    expect(depth()).toBe(0);
    expect(window.location.hash).toBe(ADDRESS);
  });

  it("closes the dialog first and the panel second", async () => {
    await run(() => set.panel(true));
    await run(() => set.dialog(true));
    expect(depth()).toBe(2);
    await back();
    expect(shown).toEqual({ panel: true, dialog: false });
    await back();
    expect(shown).toEqual({ panel: false, dialog: false });
    expect(depth()).toBe(0);
  });

  it("leaves the upper one open when the lower one is closed from outside", async () => {
    await run(() => set.panel(true));
    await run(() => set.dialog(true));
    await run(() => set.panel(false));
    expect(shown).toEqual({ panel: false, dialog: true });
    expect(depth()).toBe(1);
    await back();
    expect(shown.dialog).toBe(false);
    expect(depth()).toBe(0);
  });

  it("does not read its own way back as the user's, also for two at once and with a third open", async () => {
    await run(() => set.panel(true));
    await run(() => set.dialog(true));
    await run(() => {
      set.panel(false);
      set.dialog(false);
    });
    expect(depth()).toBe(0);
    await run(() => set.panel(true));
    expect(shown.panel).toBe(true);
    expect(depth()).toBe(1);
  });

  it("takes a new entry for one that stays open", async () => {
    refuse = true;
    await run(() => set.dialog(true));
    await back();
    expect(shown.dialog).toBe(true);
    expect(depth()).toBe(1);
  });

  it("keeps a lower addressed overlay closed under an upper one", async () => {
    await run(() => openInAddress("ask", "1"));
    function Ask() {
      useBackToClose(true, () => closeInAddress("ask"), "ask");
      return null;
    }
    await mount(<Ask />);
    await run(() => set.dialog(true));
    expect(depth()).toBe(2);
    await run(() => closeInAddress("ask"));
    expect(window.location.hash).toBe(ADDRESS);
    expect(shown.dialog).toBe(true);
    expect(depth()).toBe(1);
    await back();
    expect(shown.dialog).toBe(false);
    expect(window.location.hash).toBe(ADDRESS);
    expect(depth()).toBe(0);
  });

  it("keeps an addressed viewer open when the panel under it is closed", async () => {
    function Named({ name }: { name: "ask" | "photo" }) {
      const [open, setOpen] = useState(true);
      shown[name === "ask" ? "panel" : "dialog"] = open;
      useEffect(() => {
        const read = () => setOpen(window.location.hash.includes(`${name}=`));
        window.addEventListener("hashchange", read);
        return () => window.removeEventListener("hashchange", read);
      }, []);
      useBackToClose(open, () => closeInAddress(name), name);
      return null;
    }
    await run(() => openInAddress("ask", "1"));
    await mount(<Named name="ask" />);
    await run(() => openInAddress("photo", "3"));
    await mount(<Named name="photo" />);
    expect(depth()).toBe(2);
    await run(() => closeInAddress("ask"));
    expect(shown).toEqual({ panel: false, dialog: true });
    expect(window.location.hash).toBe(`${ADDRESS}?photo=3`);
    expect(depth()).toBe(1);
    await back();
    expect(shown.dialog).toBe(false);
    expect(window.location.hash).toBe(ADDRESS);
    expect(depth()).toBe(0);
  });

  // At desktop width the panel lies under the viewer, so the order the two mount in must not matter.
  it.each([["photo", "ask"], ["ask", "photo"]] as const)(
    "closes the viewer of a link first and keeps the panel beside it, %s mounted first",
    async (first, second) => {
      let open = { ask: true, photo: true };
      function Named({ name }: { name: "ask" | "photo" }) {
        const [isOpen, setOpen] = useState(true);
        open = { ...open, [name]: isOpen };
        useEffect(() => {
          const read = () => setOpen(window.location.hash.includes(`${name}=`));
          window.addEventListener("hashchange", read);
          return () => window.removeEventListener("hashchange", read);
        }, []);
        useBackToClose(isOpen, () => closeInAddress(name), name, name === "ask");
        return null;
      }
      await run(() => (window.location.hash = `${ADDRESS}?ask=1&photo=3`));
      await mount(
        <>
          <Named name={first} />
          <Named name={second} />
        </>,
      );
      await rest();
      expect(depth()).toBe(2);
      await back();
      expect(open).toEqual({ ask: true, photo: false });
      expect(window.location.hash).toBe(`${ADDRESS}?ask=1`);
      await back();
      expect(open).toEqual({ ask: false, photo: false });
      expect(window.location.hash).toBe(ADDRESS);
      expect(depth()).toBe(0);
    },
  );

  it("goes past the entry it left behind when the screen changed under an overlay", async () => {
    await run(() => set.panel(true));
    await run(() => (window.location.hash = "#/compare"));
    expect(shown.panel).toBe(false);
    // One back, not two, to the screen the panel lay over.
    await back();
    expect(window.location.hash).toBe(ADDRESS);
    expect(depth()).toBe(0);
  });
});

describe("the shared dialog", () => {
  it("is closed by back, also when it keeps its own state, and returns the focus", async () => {
    const host = await mount(<Dialog trigger={<button type="button">Open</button>} title="Sure?" />);
    const opener = host.querySelector("button")!;
    for (const close of [() => window.history.back(), () => press("Escape")]) {
      await run(() => {
        opener.focus();
        opener.click();
      });
      expect(depth()).toBe(1);
      await run(close);
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      expect(depth()).toBe(0);
      expect(document.activeElement).toBe(opener);
    }
  });
});
