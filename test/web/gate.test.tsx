/**
 * @vitest-environment jsdom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  loadSession: vi.fn(),
  loadListings: vi.fn(),
  loadAssumptions: vi.fn(),
  storedToken: vi.fn(() => ""),
  rememberToken: vi.fn(),
}));

vi.mock("../../web/src/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
  loadSession: api.loadSession,
  loadListings: api.loadListings,
  loadAssumptions: api.loadAssumptions,
  loadAiSettings: vi.fn(() => Promise.resolve(null)),
  loadListing: vi.fn(),
  loadListingInquiry: vi.fn(),
  extractListingWithAi: vi.fn(),
  rememberToken: api.rememberToken,
  removeListing: vi.fn(),
  saveAiSettings: vi.fn(),
  saveAssumptions: vi.fn(),
  saveListing: vi.fn(),
  storedToken: api.storedToken,
  testAiConnection: vi.fn(),
}));

import { App } from "../../web/src/App";
import { ApiError } from "../../web/src/api";
import { APP_WAIT } from "./app-wait";

describe("desk auth gate", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "", "#/");
    api.loadSession.mockReset();
    api.loadListings.mockReset();
    api.loadAssumptions.mockReset();
    api.storedToken.mockReset();
    api.storedToken.mockReturnValue("");
    api.loadListings.mockResolvedValue([]);
    api.loadAssumptions.mockResolvedValue({ assumptions: {}, states: [] });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
  });

  async function render() {
    await act(async () => {
      root.render(<App />);
    });
  }

  it("shows no token prompt in proxy mode and loads without a bearer token", async () => {
    api.loadSession.mockResolvedValue({ mode: "proxy" });
    await render();
    await vi.waitFor(() => {
      expect(api.loadListings).toHaveBeenCalledWith("");
    }, APP_WAIT);
    expect(document.body.textContent).not.toContain("Paste the ingest token");
    expect(document.body.textContent).not.toContain("Forget the token");
  });

  it("shows the token prompt in token mode and does not load yet", async () => {
    api.loadSession.mockResolvedValue({ mode: "token" });
    await render();
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain("Paste the ingest token");
    }, APP_WAIT);
    expect(api.loadListings).not.toHaveBeenCalled();
  });

  it("falls back to the token prompt when the session call fails", async () => {
    api.loadSession.mockRejectedValue(new Error("offline"));
    await render();
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain("Paste the ingest token");
    }, APP_WAIT);
  });

  it("asks for a reload on 401 in proxy mode instead of showing the token prompt", async () => {
    api.loadSession.mockResolvedValue({ mode: "proxy" });
    api.loadListings.mockRejectedValue(new ApiError(401, "Invalid ingest token."));
    await render();
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain("Your session has ended");
    }, APP_WAIT);
    expect(document.body.textContent).not.toContain("Paste the ingest token");
  });

  async function submit(value: string) {
    const input = document.querySelector<HTMLInputElement>('input[name="token"]')!;
    // React reads the change from the native setter, not from `.value =`.
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      set.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      input.form!.requestSubmit();
    });
  }

  it("says a wrong token is refused and keeps the input", async () => {
    api.loadSession.mockResolvedValue({ mode: "token" });
    api.loadListings.mockRejectedValue(new ApiError(401, "Invalid ingest token."));
    await render();
    await submit("wrong-token");
    await vi.waitFor(() => {
      expect(document.querySelector('[role="alert"]')?.textContent).toContain("did not accept this token");
    }, APP_WAIT);
    const input = document.querySelector<HTMLInputElement>('input[name="token"]')!;
    expect(input.value).toBe("wrong-token");
    expect(input.labels?.[0]?.textContent).toBe("Server token");
    expect(input.type).toBe("password");
    await act(async () => {
      document.querySelector<HTMLButtonElement>('button[aria-label="Show the token"]')!.click();
    });
    expect(input.type).toBe("text");
  });

  it("keeps the typed token when the unset card's next check refuses it", async () => {
    api.loadSession.mockResolvedValue({ mode: "token" });
    api.loadListings
      .mockRejectedValueOnce(new ApiError(503, "Ingest token is not configured."))
      .mockRejectedValue(new ApiError(401, "Invalid ingest token."));
    await render();
    await submit("wrong-token");
    expect(document.querySelector('input[name="token"]')).toBeNull();
    await act(async () => {
      document.querySelector("button")!.click();
    });
    await vi.waitFor(() => {
      expect(document.querySelector('[role="alert"]')?.textContent).toContain("did not accept this token");
    }, APP_WAIT);
    expect(document.querySelector<HTMLInputElement>('input[name="token"]')!.value).toBe("wrong-token");
  });

  it("shows that the server has no token set, without a form, and checks again", async () => {
    api.loadSession.mockResolvedValue({ mode: "token" });
    api.storedToken.mockReturnValue("any");
    api.loadListings.mockRejectedValue(new ApiError(503, "Ingest token is not configured."));
    await render();
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain("INGEST_TOKEN is set");
    }, APP_WAIT);
    expect(document.querySelector("form, input")).toBeNull();
    api.loadListings.mockResolvedValue([]);
    await act(async () => {
      document.querySelector("button")!.click();
    });
    await vi.waitFor(() => {
      expect(document.querySelector("nav")).not.toBeNull();
    }, APP_WAIT);
  });
});
