import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const src = path.resolve("web/src");
// Every file, as `git grep` would search it: a new kind of source must not slip past.
const files = fs.readdirSync(src, { recursive: true, encoding: "utf8" }).filter((file) => fs.statSync(path.join(src, file)).isFile());
const read = (file: string) => fs.readFileSync(path.join(src, file), "utf8");
const tokens = read("tokens.css").replace(/\/\*[\s\S]*?\*\//g, "");

const [normal, reduced = ""] = tokens.split("@media (prefers-reduced-motion: reduce)");
const defined = new Set([...normal!.matchAll(/(--motion-[\w-]+)\s*:/g)].map((match) => match[1]!));
/** The one `:root` block inside the query. */
const inReduced = /^\s*\{\s*:root\s*\{([^}]*)\}/.exec(reduced)?.[1] ?? "";

describe("motion tokens", () => {
  it("names every animation of the design", () => {
    for (const name of ["overlay-in", "overlay-out", "pop-in", "pop-out", "panel-in", "panel-out", "sheet-in", "sheet-out", "fade", "fade-out", "shimmer"]) {
      expect(defined).toContain(`--motion-${name}`);
    }
  });

  it("sets every one to none under reduced motion, wherever it was defined", () => {
    const off = new Set([...inReduced.matchAll(/(--motion-[\w-]+)\s*:\s*none\s*;/g)].map((match) => match[1]!));
    const everywhere = [...tokens.matchAll(/(--motion-[\w-]+)\s*:/g)].map((match) => match[1]!);
    expect(everywhere.filter((name) => !off.has(name))).toEqual([]);
  });

  it("has the keyframes every animation names", () => {
    const keyframes = new Set([...tokens.matchAll(/@keyframes\s+([\w-]+)/g)].map((match) => match[1]!));
    const animations = [...normal!.matchAll(/--motion-(?!press)[\w-]+\s*:\s*([\w-]+)/g)].map((match) => match[1]!);
    expect(animations.filter((name) => !keyframes.has(name))).toEqual([]);
  });

  it("is defined wherever the desk uses it", () => {
    const missing = files.flatMap((file) =>
      [...read(file).matchAll(/var\(\s*(--motion-[\w-]+)/g)].filter((match) => !defined.has(match[1]!)).map((match) => `${file}: ${match[1]}`),
    );
    expect(missing).toEqual([]);
  });

  it("is the only place with a duration", () => {
    // The same pattern as `git grep -nE`, over the files on disk so that a new, untracked one counts too.
    const found = files
      .filter((file) => file !== "tokens.css")
      .flatMap((file) => read(file).split("\n").filter((line) => /(animation|transition)[^;]*[0-9.]+m?s/.test(line)).map((line) => `${file}: ${line.trim()}`));
    expect(found).toEqual([]);
  });
});
