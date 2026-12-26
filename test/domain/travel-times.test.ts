import { describe, expect, it, vi } from "vitest";
import { fetchDurations, readDurations, TravelServiceError } from "../../src/domain/travel-times.js";

const service = { url: "https://ors.test/base/", key: "invented" };
const home = { latitude: 48.1, longitude: 11.5 };
const places = [
  { latitude: 48.3, longitude: 10.9 },
  { latitude: 48.4, longitude: 10.8 },
];

describe("travel times client", () => {
  it("sends one matrix request per mode with longitude first and the key in the header", async () => {
    const request = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ durations: [[61.4, null]] })));
    vi.stubGlobal("fetch", request);
    expect(await fetchDurations(service, "bicycle", home, places, new AbortController().signal)).toEqual([61, null]);
    const [url, init] = request.mock.calls[0];
    expect(url).toBe("https://ors.test/base/v2/matrix/cycling-regular");
    expect(init).toMatchObject({ method: "POST", redirect: "error", headers: { authorization: "invented" } });
    expect(JSON.parse(init?.body as string)).toEqual({
      locations: [[11.5, 48.1], [10.9, 48.3], [10.8, 48.4]],
      sources: [0],
      destinations: [1, 2],
      metrics: ["duration"],
    });
  });

  it("throws on a refusal, with the status only", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("slow down", { status: 429 })));
    const failed = fetchDurations(service, "car", home, places, new AbortController().signal);
    await expect(failed).rejects.toThrow(TravelServiceError);
    await expect(failed).rejects.toMatchObject({ status: 429, message: "openrouteservice request failed (429)." });
  });

  it("stops reading an answer that is too large", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array(5 * 1024 * 1024 + 1))));
    await expect(fetchDurations(service, "car", home, places, new AbortController().signal)).rejects.toThrow("too large");
  });

  it("accepts only finite, non-negative durations, and null as no route", () => {
    expect(readDurations({ durations: [[0, null]] }, 2)).toEqual([0, null]);
    for (const bad of [null, {}, { durations: [] }, { durations: [[1]] }, { durations: [[1, -2]] }, { durations: [[1, "2"]] }]) {
      expect(() => readDurations(bad, 2), JSON.stringify(bad)).toThrow();
    }
    expect(() => readDurations({ durations: [[1, Number.NaN]] }, 2)).toThrow();
  });
});
