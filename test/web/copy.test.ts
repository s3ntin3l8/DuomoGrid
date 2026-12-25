/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { copyText } from "../../web/src/copy";

function fallback(result: boolean | Error) {
  const copied: string[] = [];
  const exec = vi.fn(() => {
    if (result instanceof Error) throw result;
    copied.push(document.querySelector("textarea")?.value ?? "");
    return result;
  });
  Object.defineProperty(document, "execCommand", { value: exec, configurable: true });
  return copied;
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "execCommand");
});

describe("copyText", () => {
  it("writes to the clipboard when there is one", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const copied = fallback(true);
    await expect(copyText("hello")).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("hello");
    expect(copied).toEqual([]);
  });

  it("uses a hidden textarea without a clipboard, as over plain HTTP on a LAN address", async () => {
    vi.stubGlobal("navigator", {});
    const copied = fallback(true);
    await expect(copyText("hello")).resolves.toBe(true);
    expect(copied).toEqual(["hello"]);
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("uses the textarea when the clipboard refuses", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn(() => Promise.reject(new Error("denied"))) } });
    const copied = fallback(true);
    await expect(copyText("hello")).resolves.toBe(true);
    expect(copied).toEqual(["hello"]);
  });

  it.each([false, new Error("not supported")])("says so when neither way works (%s)", async (result) => {
    vi.stubGlobal("navigator", {});
    fallback(result);
    await expect(copyText("hello")).resolves.toBe(false);
    expect(document.querySelector("textarea")).toBeNull();
  });
});
