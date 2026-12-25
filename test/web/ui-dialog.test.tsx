/**
 * @vitest-environment jsdom
 */
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Dialog } from "../../web/src/ui/Dialog";
import { mount, press, step } from "./ui-mount";

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');

/** Opened by a button that is not the dialog's own trigger. */
function Controlled() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Remove
      </button>
      <Dialog open={open} onOpenChange={setOpen} title="Remove the listing?">
        <button type="button">Keep it</button>
      </Dialog>
    </>
  );
}

describe("Dialog", () => {
  it("traps focus, closes on Escape and returns focus to its opener", async () => {
    const host = await mount(
      <>
        <Dialog trigger={<button type="button">Open</button>} title="Offer" actions={<button type="button">Save</button>}>
          <input aria-label="Amount" />
        </Dialog>
        <button type="button">Outside</button>
      </>,
    );
    const [opener, outside] = host.querySelectorAll("button");
    await step(() => {
      opener!.focus();
      opener!.click();
    });
    const open = dialog()!;
    expect(open.contains(document.activeElement)).toBe(true);

    await step(() => outside!.focus());
    expect(open.contains(document.activeElement)).toBe(true);

    // Tab past the last control wraps to the first, and back again.
    const controls = open.querySelectorAll<HTMLElement>("button, input");
    const first = controls[0]!;
    const last = controls[controls.length - 1]!;
    await step(() => last.focus());
    await step(() => press("Tab"));
    expect(document.activeElement).toBe(first);

    await step(() => press("Escape"));
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("returns focus to the control that opened it without a trigger", async () => {
    const host = await mount(<Controlled />);
    const opener = host.querySelector("button")!;
    await step(() => {
      opener.focus();
      opener.click();
    });
    expect(dialog()!.contains(document.activeElement)).toBe(true);
    await step(() => press("Escape"));
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
