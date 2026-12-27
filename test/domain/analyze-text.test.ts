import { describe, expect, it } from "vitest";
import { CASES, run } from "./text-fixtures.js";

/** The snapshot was written from the sentences as `analyze()` built them before they moved to `messages.ts`. */
describe("the English text of the analysis", () => {
  it.each(CASES)("stays as it was: $name", (item) => {
    const { flags, subscores, score, verdict } = run(item);
    expect({
      flags: flags.map(({ severity, title, detail }) => ({ severity, title, detail })),
      subscores: subscores.map(({ key, label, note, score: points }) => ({ key, label, note, score: points })),
      score,
      verdict,
    }).toMatchSnapshot();
  });
});
