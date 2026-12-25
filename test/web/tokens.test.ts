import fs from "node:fs";
import { describe, expect, it } from "vitest";

const css = fs.readFileSync(new URL("../../web/src/tokens.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The custom properties of every block with exactly this selector. */
function block(selector: string): Map<string, string> {
  const tokens = new Map<string, string>();
  for (const [, head, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (head!.trim() !== selector) continue;
    for (const [, name, value] of body!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) tokens.set(name!, value!.trim());
  }
  return tokens;
}

const light = block(":root");
const dark = block(':root[data-theme="dark"]');
const isColour = (value: string) => /#[0-9a-f]{3,8}\b|\b(rgb|hsl|oklch)a?\(/i.test(value);

function luminance(hex: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error(`Not a six-digit colour: ${hex}`);
  const [r, g, b] = match.slice(1).map((part) => {
    const channel = parseInt(part, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(theme: Map<string, string>, front: string, back: string): number {
  const read = (name: string) => {
    const value = theme.get(name);
    if (!value) throw new Error(`Missing token ${name}`);
    return luminance(value);
  };
  const [low, high] = [read(front), read(back)].sort((a, b) => a - b);
  return (high! + 0.05) / (low! + 0.05);
}

const TEXT = ["--ink", "--muted", "--cedar", "--good", "--warn", "--bad", "--info"];
const SURFACES = ["--paper", "--sheet", "--sunk"];
const FILLS = ["--ink", "--cedar", "--good", "--warn", "--bad", "--info"];

describe("design tokens", () => {
  it("gives every themed token a value in both themes", () => {
    const themed = [...light].filter(([, value]) => isColour(value)).map(([name]) => name);
    expect(themed.length).toBeGreaterThan(20);
    expect([...dark.keys()].sort()).toEqual(themed.sort());
  });

  describe.each([
    ["light", light],
    ["dark", dark],
  ])("%s theme", (_name, theme) => {
    const pairs: [string, string, number][] = [
      ...TEXT.flatMap((text) => SURFACES.map((surface): [string, string, number] => [text, surface, 4.5])),
      ...FILLS.map((fill): [string, string, number] => ["--on-solid", fill, 4.5]),
      ["--on-band", "--band", 4.5],
      ["--line-field", "--sheet", 3],
    ];

    it.each(pairs)("%s on %s is at least %s:1", (front, back, minimum) => {
      expect(contrast(theme, front, back)).toBeGreaterThanOrEqual(minimum);
    });
  });
});

describe("print", () => {
  /** What is inside `@media print`, up to its closing brace. */
  const print = /@media print\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/.exec(css)?.[1] ?? "";

  it("sets the light values whatever data-theme says", () => {
    const [, selector, body] = /^\s*([^{}]+)\{([^}]*)\}\s*$/.exec(print)!;
    expect(selector!.split(",").map((part) => part.trim())).toEqual([":root", ':root[data-theme="dark"]']);
    const values = new Map([...body!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name!, value!.trim()]));
    expect(values).toEqual(new Map([...light].filter(([name]) => dark.has(name))));
    expect(body).toContain("color-scheme: light !important;");
  });
});
