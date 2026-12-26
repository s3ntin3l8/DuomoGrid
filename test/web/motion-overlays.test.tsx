/**
 * @vitest-environment jsdom
 */
import fs from "node:fs";
import { act, useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { DeskListing } from "../../web/src/api";
import { Gallery, Lightbox, ListingViewer } from "../../web/src/Gallery";
import { Dialog } from "../../web/src/ui/Dialog";
import { Popover } from "../../web/src/ui/Popover";
import { settleExitsOnReducedMotion } from "../../web/src/ui/settleExits";
import { Tabs } from "../../web/src/ui/Tabs";
import { Toaster, useSaveToast } from "../../web/src/ui/Toast";
import { mount, press, step } from "./ui-mount";

const read = (file: string) => fs.readFileSync(`web/src/${file}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/**
 * jsdom neither runs animations nor resolves `var()`, so the rules of ui.css get the value of their token written in,
 * from the normal block of tokens.css or from the reduced-motion one.
 */
function styles(reducedMotion: boolean): HTMLStyleElement {
  const [normal, reduced] = read("tokens.css").split("@media (prefers-reduced-motion: reduce)");
  const values = new Map(
    [...(reducedMotion ? reduced! : normal!).matchAll(/(--motion-[\w-]+)\s*:\s*([^;]+);/g)].map((match) => [match[1]!, match[2]!.split(" ")[0]!]),
  );
  // The rules for a wide screen: what stands in a media query is left out.
  const wide = read("ui/ui.css").replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, "");
  const rules = [...wide.matchAll(/[^{}]+\{\s*animation: var\((--motion-[\w-]+)\);\s*\}/g)];
  const style = document.createElement("style");
  style.textContent = rules.map(([rule, name]) => rule.replace(/animation: var\([^)]+\)/, `animation-name: ${values.get(name!)}`)).join("\n");
  document.head.appendChild(style);
  return style;
}

/** What the browser fires when the leaving animation is over. */
async function finish(node: Element | null) {
  const animationName = getComputedStyle(node!).animationName;
  await step(() => {
    node!.dispatchEvent(Object.assign(new Event("animationend", { bubbles: true }), { animationName }));
  });
  // Removing it starts the timer in which Radix gives the focus back.
  await step(() => {});
}

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const scrim = () => document.querySelector<HTMLElement>(".ui-scrim");

function Removal() {
  const [name, setName] = useState<string | null>(null);
  return (
    <>
      <button type="button" onClick={() => setName("Home")}>
        Remove
      </button>
      <Dialog open={name !== null} onOpenChange={() => setName(null)} title={`Remove ${name ?? ""}?`}>
        <button type="button">Keep it</button>
      </Dialog>
    </>
  );
}

async function openFrom(host: HTMLElement): Promise<HTMLButtonElement> {
  const opener = host.querySelector("button")!;
  await step(() => {
    opener.focus();
    opener.click();
  });
  return opener;
}

beforeAll(() => {
  // Radix asks for it when an animation ends; jsdom has none.
  globalThis.CSS ??= {} as typeof CSS;
  CSS.escape ??= (value: string) => value;
});

let style: HTMLStyleElement;
afterEach(() => style.remove());

describe("leaving an overlay", () => {
  it("keeps a dialog, inert and unchanged, until its animation ends", async () => {
    style = styles(false);
    await openFrom(await mount(<Removal />));
    expect(getComputedStyle(dialog()!).animationName).toBe("fade-in");

    await step(() => press("Escape"));
    const leaving = dialog()!;
    expect(leaving.dataset.state).toBe("closed");
    expect(getComputedStyle(leaving).animationName).toBe("fade-out");
    expect(leaving.hasAttribute("inert")).toBe(true);
    expect(leaving.textContent).toContain("Remove Home?");

    await finish(scrim());
    await finish(leaving);
    expect(dialog()).toBeNull();
    expect(scrim()).toBeNull();
  });

  it("returns the focus to the opener after the animation", async () => {
    style = styles(false);
    for (const node of [<Removal />, <Dialog trigger={<button type="button">Open</button>} title="Offer" />]) {
      const opener = await openFrom(await mount(node));
      await step(() => press("Escape"));
      expect(document.activeElement).not.toBe(opener);
      await finish(scrim());
      await finish(dialog());
      expect(document.activeElement).toBe(opener);
      opener.parentElement!.remove();
    }
  });

  it("removes a dialog at once under reduced motion", async () => {
    style = styles(true);
    const opener = await openFrom(await mount(<Removal />));
    await act(async () => press("Escape"));
    expect(dialog()).toBeNull();
    expect(scrim()).toBeNull();
    await step(() => {});
    expect(document.activeElement).toBe(opener);
  });

  it("keeps a popover until its animation ends", async () => {
    style = styles(false);
    await openFrom(await mount(<Popover trigger={<button type="button">More</button>} label="More">Print</Popover>));
    await step(() => press("Escape"));
    const leaving = dialog()!;
    expect(leaving.hasAttribute("inert")).toBe(true);
    await finish(leaving);
    expect(dialog()).toBeNull();
  });

  it("keeps the toast until its animation ends, without a second press", async () => {
    style = styles(false);
    let undone = 0;
    function Save() {
      const toast = useSaveToast();
      return (
        <button type="button" onClick={() => toast.saved({ undo: () => (undone += 1) })}>
          Save
        </button>
      );
    }
    const host = await mount(
      <>
        <Save />
        <Toaster />
      </>,
    );
    await openFrom(host);
    await step(() => host.querySelector<HTMLButtonElement>(".ui-toast-action")!.click());
    const leaving = host.querySelector<HTMLElement>(".ui-toast")!;
    expect(leaving.dataset.state).toBe("closed");
    expect(leaving.hasAttribute("inert")).toBe(true);
    await finish(leaving);
    expect(host.querySelector(".ui-toast")).toBeNull();
    expect(undone).toBe(1);
  });

  it("removes a leaving dialog when reduced motion comes on during its animation", async () => {
    const query = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal("matchMedia", () => query);
    const stop = settleExitsOnReducedMotion();
    style = styles(false);
    await openFrom(await mount(<Removal />));
    await step(() => press("Escape"));
    expect(dialog()).not.toBeNull();

    style.remove();
    style = styles(true);
    query.matches = true;
    await step(() => {
      query.dispatchEvent(new Event("change"));
    });
    expect(dialog()).toBeNull();
    expect(scrim()).toBeNull();
    stop();
    vi.unstubAllGlobals();
  });

  it("leaves reduced motion alone when it cannot be asked for, or is off", async () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(() => settleExitsOnReducedMotion()()).not.toThrow();
    const query = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal("matchMedia", () => query);
    const stop = settleExitsOnReducedMotion();
    style = styles(false);
    await openFrom(await mount(<Removal />));
    await step(() => press("Escape"));
    await step(() => {
      query.dispatchEvent(new Event("change"));
    });
    expect(dialog()).not.toBeNull();
    stop();
    vi.unstubAllGlobals();
  });

  const two = [
    { id: "one", label: "One", content: <p>First</p> },
    { id: "two", label: "Two", content: <p>Second</p> },
  ];
  const second = () => document.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1]!;
  const panels = () => [...document.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
  async function switchTab() {
    await step(() => {
      second().dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    });
  }

  it("keeps the panel being left, inert, while the next one fades in", async () => {
    style = styles(false);
    const host = await mount(<Tabs label="Sections" tabs={two} />);
    await switchTab();
    const [left, next] = panels();
    expect(getComputedStyle(left!).animationName).toBe("fade-out");
    expect(getComputedStyle(next!).animationName).toBe("fade-in");
    expect(left!.hidden).toBe(false);
    expect(left!.hasAttribute("inert")).toBe(true);
    expect(next!.hasAttribute("inert")).toBe(false);
    expect(host.textContent).toContain("First");
    expect(host.textContent).toContain("Second");

    await finish(left!);
    expect(left!.hidden).toBe(true);
    expect(host.textContent).not.toContain("First");
    host.remove();
  });

  it("starts on the tab it is told to, and takes none", async () => {
    style = styles(false);
    const host = await mount(<Tabs label="Sections" tabs={two} defaultValue="two" />);
    expect(host.textContent).toContain("Second");
    expect(host.textContent).not.toContain("First");
    host.remove();
    expect((await mount(<Tabs label="Sections" tabs={[]} />)).querySelector('[role="tab"]')).toBeNull();
  });

  it("switches tabs at once under reduced motion", async () => {
    style = styles(true);
    const host = await mount(<Tabs label="Sections" tabs={two} />);
    await switchTab();
    expect(panels()[0]!.hidden).toBe(true);
    expect(host.textContent).not.toContain("First");
    host.remove();
  });
});

describe("leaving the viewer the address names", () => {
  const image = { kind: "photo", url: "https://pictures.immobilienscout24.de/1.jpg", copyPath: null, caption: null };
  const row = { id: "a", coverUrl: null, listing: { title: "Home", images: [image] } } as unknown as DeskListing;

  it("keeps it until the animation ends, then gives the focus back to the cover", async () => {
    window.history.replaceState(null, "", "#/listing/a");
    style = styles(false);
    const host = await mount(
      <>
        <Gallery row={row} part="cover" />
        <ListingViewer row={row} />
      </>,
    );
    const cover = await openFrom(host);
    await step(() => {});
    expect(window.location.hash).toContain("photo=1");

    await step(() => press("Escape"));
    // Closing goes back through the history, which arrives when it arrives.
    await vi.waitFor(() => expect(dialog()!.dataset.state).toBe("closed"));
    expect(window.location.hash).not.toContain("photo");
    const leaving = dialog()!;
    expect(leaving.hasAttribute("inert")).toBe(true);

    await finish(scrim());
    await finish(leaving);
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(cover);
  });
});

describe("the household's own photos", () => {
  const list = [
    { url: null, copyPath: "/one.jpg", caption: "Hall" },
    { url: "https://example.org/2.jpg", copyPath: null, caption: null },
  ] as unknown as Parameters<typeof Lightbox>[0]["open"]["list"];

  it("steps with the arrow keys and closes on Escape", async () => {
    style = styles(true);
    const steps: number[] = [];
    let closed = 0;
    await mount(<Lightbox open={{ list, index: 0 }} onClose={() => (closed += 1)} onStep={(by) => steps.push(by)} />);
    await step(() => press("ArrowLeft", dialog()));
    await step(() => press("ArrowRight", dialog()));
    expect(steps).toEqual([-1, 1]);
    await step(() => press("Escape", dialog()));
    expect(closed).toBe(1);
  });

  it("shows nothing for a picture the list no longer has", async () => {
    style = styles(true);
    await mount(<Lightbox open={{ list, index: 2 }} onClose={() => {}} onStep={() => {}} />);
    expect(dialog()).toBeNull();
  });
});
