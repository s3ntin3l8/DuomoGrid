/**
 * @vitest-environment jsdom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Gallery } from "../../web/src/Gallery";
import { imageNode } from "../../web/src/images";
import { DeskToken, StoredImage } from "../../web/src/StoredImage";
import type { DeskListing } from "../../web/src/api";

const PORTAL = "https://pictures.immobilienscout24.de/a.jpg";
const COPY = "/listings/l1/images/i1";
const GONE = "Image no longer available";
const NOTE = "Images load from the portal";

/** Every observer waits until a test says its element came into view. */
let observers: { element: Element; near: () => void }[] = [];
let auto = true;
class FakeObserver {
  private element: Element | null = null;
  constructor(private callback: (entries: { isIntersecting: boolean }[]) => void) {}
  observe(element: Element) {
    this.element = element;
    const near = () => this.callback([{ isIntersecting: true }]);
    observers.push({ element, near });
    if (auto) near();
  }
  disconnect() {
    observers = observers.filter((item) => item.element !== this.element);
  }
}

const fetchMock = vi.fn<typeof fetch>();
let made = 0;
const create = vi.fn(() => `blob:copy-${++made}`);
const revoke = vi.fn();

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  observers = [];
  auto = true;
  made = 0;
  fetchMock.mockReset().mockImplementation(async () => new Response("bytes"));
  create.mockClear();
  revoke.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  URL.createObjectURL = create;
  URL.revokeObjectURL = revoke;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function render(node: React.ReactNode, token = "") {
  await act(async () => {
    root.render(<DeskToken.Provider value={token}>{node}</DeskToken.Provider>);
  });
}

const picture = (copyPath: string | null = COPY) => <StoredImage copyPath={copyPath} url={PORTAL} alt="" goneText={GONE} />;
const img = () => host.querySelector("img");
const fail = async () => act(async () => void img()?.dispatchEvent(new Event("error")));
const portalSources = () => host.querySelectorAll(`[src="${PORTAL}"]`).length;
const sentHeaders = () => fetchMock.mock.calls[0]?.[1]?.headers;

describe("a stored image", () => {
  it("sends the token with the copy request, to the desk's own path", async () => {
    await render(picture(), "secret");
    expect(fetchMock.mock.calls[0]?.[0]).toBe(COPY);
    expect(sentHeaders()).toEqual({ authorization: "Bearer secret" });
  });

  it("sends no Authorization header without a token", async () => {
    await render(picture());
    expect(sentHeaders()).toEqual({});
  });

  it("never sends the token to another origin", async () => {
    await render(picture("//mms.immowelt.de/x"), "secret");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(img()?.getAttribute("src")).toBe(PORTAL);
  });

  it("falls back to the portal when the copy path is not a valid address", async () => {
    await render(picture("http://["), "secret");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(img()?.getAttribute("src")).toBe(PORTAL);
  });

  it("never uses the portal address while a working copy loads or shows", async () => {
    let answer: (response: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await render(picture());
    expect(portalSources()).toBe(0);
    await act(async () => answer(new Response("bytes")));
    expect(img()?.getAttribute("src")).toBe("blob:copy-1");
    expect(portalSources()).toBe(0);
  });

  it("falls back to the portal on a 404, then to the placeholder", async () => {
    fetchMock.mockImplementation(async () => new Response("", { status: 404 }));
    await render(picture());
    expect(img()?.getAttribute("src")).toBe(PORTAL);
    expect(img()?.getAttribute("referrerpolicy")).toBe("no-referrer");
    await fail();
    expect(img()).toBeNull();
    expect(host.textContent).toBe(GONE);
  });

  it("falls back to the portal when the copy does not decode, and releases it", async () => {
    await render(picture());
    await fail();
    expect(img()?.getAttribute("src")).toBe(PORTAL);
    expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:copy-1");
  });

  it("uses the portal address without a referrer when there is no copy", async () => {
    await render(picture(null));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(img()?.getAttribute("src")).toBe(PORTAL);
    expect(img()?.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  it("requests nothing until the image is near the viewport", async () => {
    auto = false;
    await render(
      <>
        {picture()}
        {picture(null)}
      </>,
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(img()).toBeNull();
    await act(async () => observers.forEach((item) => item.near()));
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(host.querySelectorAll("img")).toHaveLength(2);
  });

  it("shares one request between two users and revokes the URL when the last one goes", async () => {
    await render([<div key="a">{picture()}</div>, <div key="b">{picture()}</div>]);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledOnce();
    await render([<div key="a">{picture()}</div>]);
    expect(revoke).not.toHaveBeenCalled();
    await render([]);
    expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:copy-1");
  });

  it("makes no object URL, and asks the portal nothing, when unmounted while loading", async () => {
    let answer: (response: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await render(picture());
    await render(null);
    await act(async () => answer(new Response("bytes")));
    expect(create).not.toHaveBeenCalled();
    expect(portalSources()).toBe(0);
  });
});

describe("the map card's image", () => {
  it("loads only when shown and revokes the URL when the card closes, again on reopening", async () => {
    const photo = imageNode({ copyPath: COPY, url: PORTAL }, "map-card-photo");
    expect(fetchMock).not.toHaveBeenCalled();
    for (const turn of [1, 2]) {
      await act(async () => photo.show("secret"));
      await vi.waitFor(() => expect(photo.node.querySelector("img")?.getAttribute("src")).toBe(`blob:copy-${turn}`));
      photo.release();
      expect(revoke).toHaveBeenLastCalledWith(`blob:copy-${turn}`);
      expect(photo.node.querySelector("img")).toBeNull();
    }
  });

  it("keeps the empty box when neither address works", async () => {
    const photo = imageNode({ copyPath: null, url: PORTAL }, "map-card-photo");
    photo.show("");
    photo.node.querySelector("img")?.dispatchEvent(new Event("error"));
    expect(photo.node.childElementCount).toBe(0);
    expect(photo.node.className).toBe("image-box map-card-photo");
  });
});

describe("the gallery", () => {
  const row = (images: { kind: "photo" | "floorplan"; copyPath: string | null }[]) =>
    ({ listing: { images: images.map((image, index) => ({ ...image, caption: null, url: `${PORTAL}?${index}` })) } }) as unknown as DeskListing;
  const notes = () => (host.textContent ?? "").split(NOTE).length - 1;
  const both = (value: DeskListing) => (
    <>
      <Gallery row={value} part="photos" />
      <Gallery row={value} part="floorplans" />
    </>
  );

  it("mentions the portal only when a shown image has no copy, and only once", async () => {
    await render(both(row([{ kind: "photo", copyPath: COPY }, { kind: "floorplan", copyPath: "/listings/l1/images/i2" }])));
    expect(notes()).toBe(0);
    await render(both(row([{ kind: "photo", copyPath: null }, { kind: "floorplan", copyPath: null }])));
    expect(notes()).toBe(1);
    await render(both(row([{ kind: "photo", copyPath: COPY }, { kind: "floorplan", copyPath: null }])));
    expect(notes()).toBe(1);
  });

  it("shares the strip's copy with the lightbox and keeps the link to the original", async () => {
    await render(<Gallery row={row([{ kind: "photo", copyPath: COPY }])} part="photos" />);
    await act(async () => host.querySelector<HTMLButtonElement>(".shot")?.click());
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(host.querySelector(".lightbox img")?.getAttribute("src")).toBe("blob:copy-1");
    expect(host.querySelector(".lightbox a")?.getAttribute("href")).toBe(`${PORTAL}?0`);
    expect(host.querySelectorAll(`[src^="${PORTAL}"]`)).toHaveLength(0);
  });
});
