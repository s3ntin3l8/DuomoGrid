// Writes every raster icon from the two drawings in design/icon/ (`make icons`). The PNGs are committed.
// The drawings are rectangles and quarter circles only, so this reads just that much SVG and rasterises it
// itself: no dependency and no browser.
import { Buffer } from "node:buffer";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SAMPLES = 8; // per pixel and axis
const ROUNDED = 0.22; // the extension's corner radius, as a share of the side

const attribute = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** One subpath as its bounding box and, for a quarter circle, the circle that cuts it. */
function shapeOf(subpath, fill) {
  const xs = [];
  const ys = [];
  let circle;
  let x = 0;
  let y = 0;
  for (const [, command, list] of subpath.matchAll(/([A-Z])([^A-Z]*)/g)) {
    const n = list.trim().split(/[\s,]+/).map(Number);
    if (command === "Z") continue;
    if (command === "M") [x, y] = n;
    else if (command === "H") [x] = n;
    else if (command === "V") [y] = n;
    else if (command === "A") {
      const [r, , , large, sweep, toX, toY] = n;
      // A quarter circle's centre is the corner its two ends span, on the side the sweep flag picks.
      if (large !== 0 || Math.abs(toX - x) !== r || Math.abs(toY - y) !== r) throw new Error(`not a quarter circle: ${subpath}`);
      const side = sweep ? 1 : -1;
      circle = { cx: (x + toX - side * (toY - y)) / 2, cy: (y + toY + side * (toX - x)) / 2, r };
      xs.push(circle.cx);
      ys.push(circle.cy);
      [x, y] = [toX, toY];
    } else throw new Error(`unsupported path command ${command}`);
    xs.push(x);
    ys.push(y);
  }
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), circle, color: rgb(fill) };
}

function readDrawing(name) {
  const svg = fs.readFileSync(path.join(root, "design/icon", name), "utf8");
  const size = Number(attribute(svg, "viewBox").split(" ")[2]);
  const rect = /<rect[^>]*>/.exec(svg)[0];
  const shapes = [...svg.matchAll(/<path[^>]*>/g)].flatMap(([tag]) =>
    attribute(tag, "d")
      .split(/(?=M)/)
      .map((subpath) => shapeOf(subpath, attribute(tag, "fill"))),
  );
  return { size, radius: Number(attribute(rect, "rx") ?? 0), background: rgb(attribute(rect, "fill")), shapes };
}

function colorAt({ size, radius, background, shapes }, x, y) {
  for (const { x0, y0, x1, y1, circle, color } of shapes) {
    if (x < x0 || x >= x1 || y < y0 || y >= y1) continue;
    if (!circle || (x - circle.cx) ** 2 + (y - circle.cy) ** 2 <= circle.r ** 2) return color;
  }
  const dx = x - Math.min(Math.max(x, radius), size - radius);
  const dy = y - Math.min(Math.max(y, radius), size - radius);
  return dx * dx + dy * dy <= radius * radius ? background : null;
}

/** 8-bit pixels, RGBA when `alpha`, else RGB. */
function rasterise(drawing, side, alpha) {
  const channels = alpha ? 4 : 3;
  const pixels = Buffer.alloc(side * side * channels);
  const step = drawing.size / (side * SAMPLES);
  for (let row = 0; row < side; row++) {
    for (let column = 0; column < side; column++) {
      const sum = [0, 0, 0];
      let covered = 0;
      for (let j = 0; j < SAMPLES; j++) {
        for (let i = 0; i < SAMPLES; i++) {
          const color = colorAt(drawing, (column * SAMPLES + i + 0.5) * step, (row * SAMPLES + j + 0.5) * step);
          if (!color) continue;
          covered++;
          for (let c = 0; c < 3; c++) sum[c] += color[c];
        }
      }
      if (!alpha && covered !== SAMPLES * SAMPLES) throw new Error("an icon without alpha needs square corners");
      const at = (row * side + column) * channels;
      for (let c = 0; c < 3; c++) pixels[at + c] = covered ? Math.round(sum[c] / covered) : 0;
      if (alpha) pixels[at + 3] = Math.round((covered * 255) / (SAMPLES * SAMPLES));
    }
  }
  return pixels;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(zlib.crc32(body), body.length + 4);
  return out;
}

function png(drawing, side, alpha) {
  const pixels = rasterise(drawing, side, alpha);
  const stride = side * (alpha ? 4 : 3);
  // Each row starts with its filter byte; 0 is "none".
  const rows = Buffer.alloc((stride + 1) * side);
  for (let row = 0; row < side; row++) pixels.copy(rows, row * (stride + 1) + 1, row * stride, (row + 1) * stride);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header.set([8, alpha ? 6 : 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function write(file, data) {
  fs.writeFileSync(path.join(root, file), data);
  process.stdout.write(`${file}\n`);
}

const large = readDrawing("icon.svg");
const small = readDrawing("icon-small.svg");
const rounded = { ...large, radius: large.size * ROUNDED };

write("web/public/favicon.svg", fs.readFileSync(path.join(root, "design/icon/icon-small.svg")));
write("web/public/apple-touch-icon.png", png(large, 180, false));
write("extension/icons/icon-16.png", png(small, 16, true));
for (const side of [32, 48, 128]) write(`extension/icons/icon-${side}.png`, png(rounded, side, true));
write("ios/DuomoGrid/Assets.xcassets/AppIcon.appiconset/icon-1024.png", png(large, 1024, false));
// The app shows its own icon on the welcome screen; an AppIcon set cannot be loaded as an image.
write("ios/DuomoGrid/Assets.xcassets/AppMark.imageset/icon.png", png(large, 288, false));
