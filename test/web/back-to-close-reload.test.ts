/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from "vitest";

// A file of its own: no other copy of the module may be listening.
const ADDRESS = "#/listing/a/costs";

/** jsdom traverses a task later, and one traversal may lead to another. */
const run = async (change: () => void) => {
  change();
  for (let task = 0; task < 5; task += 1) await new Promise((resolve) => setTimeout(resolve, 5));
};
const depth = () => (window.history.state as { duomoDepth?: number } | null)?.duomoDepth ?? 0;

/** A page of its own: the module read anew; `leave` stops it listening, as a reload would. */
async function load() {
  const listened = vi.spyOn(window, "addEventListener");
  vi.resetModules();
  const module = await import("../../web/src/ui/backToClose");
  const added = listened.mock.calls.map(([type, listener]) => [type, listener] as const);
  listened.mockRestore();
  return { ...module, leave: () => added.forEach(([type, listener]) => window.removeEventListener(type, listener)) };
}

describe("after a reload", () => {
  it("still goes past an entry left behind before it", async () => {
    window.history.pushState(null, "", ADDRESS);
    const first = await load();
    await run(() => first.openInAddress("ask", "1"));
    await run(() => (window.location.hash = "#/compare"));
    first.leave();
    const second = await load();
    await run(() => window.history.back());
    expect(window.location.hash).toBe(ADDRESS);
    expect(depth()).toBe(0);
    second.leave();
  });
});
