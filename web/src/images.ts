import { authHeaders } from "./api";

/**
 * Listing images: the server's copy first, then the portal address, then nothing.
 * The copy route needs the same headers as the rest of `/listings`, which `<img src>` cannot send,
 * so a copy is fetched and shown through an object URL.
 */
export type ImageSource = { copyPath: string | null; url: string };

export type Shown = { src: string; portal: boolean } | "loading" | "gone";

type Copy = { users: number; objectUrl: string | null; controller: AbortController; url: Promise<string | null> };

/** One request and one object URL per path, for as long as anything shows it. */
const copies = new Map<string, Copy>();

async function fetchCopy(path: string, token: string, signal: AbortSignal): Promise<Blob | null> {
  try {
    // The token goes to the desk's own origin and nowhere else. Inside the try: a bad path throws.
    if (new URL(path, window.location.origin).origin !== window.location.origin) return null;
    const response = await fetch(path, { headers: authHeaders(token), signal, redirect: "error" });
    return response.ok ? await response.blob() : null;
  } catch {
    return null;
  }
}

function acquireCopy(path: string, token: string): { url: Promise<string | null>; release: () => void } {
  let copy = copies.get(path);
  if (!copy) {
    const controller = new AbortController();
    const created: Copy = { users: 0, objectUrl: null, controller, url: Promise.resolve(null) };
    created.url = fetchCopy(path, token, controller.signal).then((blob) => {
      // Everyone left while it was loading: making a URL now would leak it.
      if (!blob || controller.signal.aborted) return null;
      created.objectUrl = URL.createObjectURL(blob);
      return created.objectUrl;
    });
    copies.set(path, created);
    copy = created;
  }
  const held = copy;
  held.users += 1;
  let released = false;
  return {
    url: held.url,
    release() {
      if (released) return;
      released = true;
      held.users -= 1;
      if (held.users > 0) return;
      copies.delete(path);
      held.controller.abort();
      if (held.objectUrl) URL.revokeObjectURL(held.objectUrl);
    },
  };
}

/**
 * Walks one image down the chain and reports each step to `show`. The portal address is only
 * reported once there is no copy or it failed. `broken` is for the `<img>` error event.
 */
export function followImage(source: ImageSource, token: string, show: (shown: Shown) => void): { broken: () => void; release: () => void } {
  let copy: ReturnType<typeof acquireCopy> | null = null;
  let onPortal = false;
  let released = false;
  const dropCopy = () => {
    copy?.release();
    copy = null;
  };
  const portal = () => {
    onPortal = true;
    dropCopy();
    show({ src: source.url, portal: true });
  };
  if (source.copyPath) {
    copy = acquireCopy(source.copyPath, token);
    void copy.url.then((src) => {
      if (released) return;
      if (src) show({ src, portal: false });
      else portal();
    });
  } else {
    portal();
  }
  return {
    broken() {
      if (released) return;
      if (onPortal) show("gone");
      else portal();
    },
    release() {
      released = true;
      dropCopy();
    },
  };
}

/** `loading="lazy"` does not delay a fetch, so the viewport is watched here. */
export function whenNear(element: Element, near: () => void): () => void {
  if (typeof IntersectionObserver === "undefined") {
    near();
    return () => {};
  }
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      near();
    },
    { rootMargin: "200px" },
  );
  observer.observe(element);
  return () => observer.disconnect();
}

/**
 * The same chain for a hand-built DOM node, such as the map card. The box keeps its size in every
 * state. Nothing is requested until `show`, and `release` empties the box so it can be shown again.
 */
export function imageNode(source: ImageSource, className: string): { node: HTMLElement; show: (token: string) => void; release: () => void } {
  const node = document.createElement("span");
  node.className = `image-box ${className}`;
  let follow: ReturnType<typeof followImage> | null = null;
  const release = () => {
    follow?.release();
    follow = null;
    node.replaceChildren();
  };
  return {
    node,
    show(token) {
      release();
      follow = followImage(source, token, (shown) => {
        if (typeof shown === "string") {
          node.replaceChildren();
          return;
        }
        const image = document.createElement("img");
        image.alt = "";
        if (shown.portal) image.referrerPolicy = "no-referrer";
        image.addEventListener("error", () => follow?.broken());
        image.src = shown.src;
        node.replaceChildren(image);
      });
    },
    release,
  };
}
