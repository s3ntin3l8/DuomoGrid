import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Width, height and colour type from a PNG's IHDR chunk. */
function header(file: string) {
  const png = fs.readFileSync(path.resolve(file));
  expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), colorType: png.readUInt8(25) };
}

describe("icons", () => {
  const manifest = JSON.parse(fs.readFileSync(path.resolve("extension/manifest.json"), "utf8")) as {
    icons: Record<string, string>;
    action: { default_icon: Record<string, string> };
  };

  it.each([
    ["icons", manifest.icons],
    ["action.default_icon", manifest.action.default_icon],
  ])("has every file the manifest names under %s, in the named size", (_key, icons) => {
    expect(Object.keys(icons)).toEqual(["16", "32", "48", "128"]);
    for (const [size, file] of Object.entries(icons)) {
      expect(header(path.join("extension", file))).toMatchObject({ width: Number(size), height: Number(size) });
    }
  });

  it.each(["ic_launcher_foreground", "ic_launcher_monochrome"])("draws the paths of icon.svg in %s", (name) => {
    const paths = (file: string, attribute: RegExp) =>
      [...fs.readFileSync(path.resolve(file), "utf8").matchAll(attribute)].map((match) => match[1]);
    const drawing = paths("design/icon/icon.svg", /\sd="([^"]+)"/g);
    expect(drawing).not.toHaveLength(0);
    expect(paths(`android/app/src/main/res/drawable/${name}.xml`, /android:pathData="([^"]+)"/g)).toEqual(drawing);
  });

  it("gives iOS a 1024 px icon without an alpha channel", () => {
    expect(header("ios/DuomoGrid/Assets.xcassets/AppIcon.appiconset/icon-1024.png")).toEqual({
      width: 1024,
      height: 1024,
      colorType: 2,
    });
  });
});
