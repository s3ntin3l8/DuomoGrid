import { now } from "../../src/services/clock.js";

describe("clock", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("reads DEMO_NOW on every call", () => {
    vi.stubEnv("DEMO_NOW", "2026-10-01T09:00:00.000Z");
    expect(now().toISOString()).toBe("2026-10-01T09:00:00.000Z");
    vi.stubEnv("DEMO_NOW", "2026-09-01T09:00:00.000Z");
    expect(now().toISOString()).toBe("2026-09-01T09:00:00.000Z");
  });

  it.each(["", "not a date"])("uses the real time when DEMO_NOW is %j", (value) => {
    vi.useFakeTimers({ now: new Date("2027-03-04T05:06:07.000Z") });
    vi.stubEnv("DEMO_NOW", value);
    expect(now().toISOString()).toBe("2027-03-04T05:06:07.000Z");
  });
});
