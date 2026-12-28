/**
 * @vitest-environment jsdom
 */
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Viewer } from "../../web/src/listing/Viewer";
import { CrossFade } from "../../web/src/ui/CrossFade";
import { mountDesk, resetDevice, ROWS, run, stubServer, unmountDesk } from "./desk-mount";
import { finish, styles } from "./motion-styles";
import { mount } from "./ui-mount";
import { APP_WAIT } from "./app-wait";

// The real map needs a canvas.
vi.mock("../../web/src/Map", () => ({ ListingMap: () => <div className="fake-map" /> }));

let style: HTMLStyleElement;

beforeAll(() => {
  globalThis.CSS ??= {} as typeof CSS;
  CSS.escape ??= (value: string) => value;
});

afterEach(() => {
  style.remove();
  vi.unstubAllGlobals();
});

/** Radix tabs act on the press. */
const choose = (label: string) =>
  run(() => {
    const tab = [...document.querySelectorAll('[role="tab"]')].find((found) => found.textContent?.startsWith(label))!;
    tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
const leaving = () => [...document.querySelectorAll<HTMLElement>('.ui-cross > [data-state="inactive"]')];
const content = () => document.querySelector<HTMLElement>(".ui-cross-content")!;

async function desk(reducedMotion = false) {
  style = styles(reducedMotion);
  resetDevice();
  stubServer();
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
  await mountDesk("#/");
  await vi.waitFor(() => expect(document.querySelector(".fake-map")).not.toBeNull(), APP_WAIT);
}

describe("the shortlist's status tabs", () => {
  afterEach(unmountDesk);

  it("fade the old list out over the new one, inert, then drop it", async () => {
    await desk();
    const live = content();
    expect(leaving()).toHaveLength(0);

    await choose("Passed");
    const [old] = leaving();
    expect(old!.querySelectorAll(".sl-row")).toHaveLength(ROWS.length);
    expect(old!.hasAttribute("inert")).toBe(true);
    expect(old!.getAttribute("aria-hidden")).toBe("true");
    expect(getComputedStyle(old!).animationName).toBe("fade-out");
    expect(content()).toBe(live);
    expect(getComputedStyle(live).animationName).toBe("fade-in");
    expect(live.querySelectorAll(".sl-row")).toHaveLength(0);

    await finish(old!);
    expect(leaving()).toHaveLength(0);
  });

  it("keeps one outgoing list when the tabs change again before it is gone", async () => {
    await desk();
    await choose("Passed");
    await choose("Open");
    expect(leaving()).toHaveLength(1);
    expect(leaving()[0]!.querySelectorAll(".sl-row")).toHaveLength(0);
  });

  it("leaves the map as the same node", async () => {
    await desk();
    const map = document.querySelector(".fake-map");
    await choose("Passed");
    expect(document.querySelectorAll(".fake-map")).toHaveLength(1);
    expect(document.querySelector(".fake-map")).toBe(map);
  });

  it("leaves no outgoing list under reduced motion", async () => {
    await desk(true);
    await choose("Passed");
    expect(leaving()).toHaveLength(0);
  });
});

describe("the viewer's tabs", () => {
  const images = (["photo", "floorplan"] as const).map((kind) => ({ kind, url: `https://pictures.immobilienscout24.de/${kind}.jpg`, copyPath: null, caption: null }));
  const open = (reducedMotion = false) => {
    style = styles(reducedMotion);
    return mount(<Viewer title="Home" images={images} start={{ kind: "photo", index: 0 }} onClose={() => {}} returnFocus={{ current: null }} />);
  };

  it("fade the old pictures out, inert, then drop them", async () => {
    await open();
    const live = content();
    await choose("Floor plans");
    const [old] = leaving();
    expect(old!.querySelector("img")!.getAttribute("src")).toContain("photo");
    expect(old!.hasAttribute("inert")).toBe(true);
    expect(content()).toBe(live);
    expect(live.querySelector("img")!.getAttribute("src")).toContain("floorplan");

    await finish(old!);
    expect(leaving()).toHaveLength(0);
  });

  it("leave no outgoing layer under reduced motion", async () => {
    await open(true);
    await choose("Floor plans");
    expect(leaving()).toHaveLength(0);
  });
});

describe("what was scrolled", () => {
  it("stays where it was in the outgoing copy", async () => {
    style = styles(false);
    let change = () => {};
    function Strip() {
      const [on, setOn] = useState("one");
      change = () => setOn("two");
      return (
        <CrossFade on={on}>
          <ul>{on}</ul>
        </CrossFade>
      );
    }
    await mount(<Strip />);
    document.querySelector("ul")!.scrollLeft = 40;
    await run(change);
    expect(leaving()[0]!.querySelector("ul")!.scrollLeft).toBe(40);
  });
});
