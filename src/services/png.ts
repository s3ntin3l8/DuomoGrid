/**
 * A decoder for the one kind of PNG the desk asks a map service for: 8-bit RGBA, not interlaced. Anything else
 * throws. It uses Node's own zlib, so there is no dependency to install.
 */
import { inflateSync } from "node:zlib";

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

import type { Pixel } from "../domain/broadband.js";

/** The pixels row by row. The image has to be exactly `size` × `size`. */
export function decodeRgbaPng(data: Uint8Array, size: number): Pixel[][] {
  const bytes = Buffer.from(data);
  if (!bytes.subarray(0, 8).equals(SIGNATURE)) throw new Error("Not a PNG.");
  const idat: Buffer[] = [];
  let header = false;
  for (let at = 8; at + 8 <= bytes.length; ) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString("latin1", at + 4, at + 8);
    const chunk = bytes.subarray(at + 8, at + 8 + length);
    if (chunk.length !== length) throw new Error("Cut-off PNG.");
    if (type === "IHDR") {
      // Width, height, depth 8, colour type 6 (RGBA), deflate, adaptive filter, not interlaced.
      const expected = Buffer.from([8, 6, 0, 0, 0]);
      if (chunk.readUInt32BE(0) !== size || chunk.readUInt32BE(4) !== size || !chunk.subarray(8, 13).equals(expected)) {
        throw new Error("Unexpected PNG format.");
      }
      header = true;
    }
    if (type === "IDAT") idat.push(chunk);
    at += 12 + length;
  }
  if (!header || !idat.length) throw new Error("PNG without an image.");

  const stride = size * 4;
  const raw = inflateSync(Buffer.concat(idat), { maxOutputLength: size * (stride + 1) });
  if (raw.length !== size * (stride + 1)) throw new Error("PNG of the wrong size.");
  const out = Buffer.alloc(size * stride);
  for (let y = 0; y < size; y++) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) throw new Error("Unknown PNG filter.");
    for (let x = 0; x < stride; x++) {
      const at = y * stride + x;
      const left = x >= 4 ? out[at - 4] : 0;
      const up = y > 0 ? out[at - stride] : 0;
      const corner = x >= 4 && y > 0 ? out[at - stride - 4] : 0;
      const predicted = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter];
      out[at] = (raw[y * (stride + 1) + 1 + x] + predicted) & 255;
    }
  }
  return Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_, x) => [...out.subarray(y * stride + x * 4, y * stride + x * 4 + 4)] as Pixel),
  );
}

function paeth(left: number, up: number, corner: number): number {
  const estimate = left + up - corner;
  const byLeft = Math.abs(estimate - left);
  const byUp = Math.abs(estimate - up);
  const byCorner = Math.abs(estimate - corner);
  if (byLeft <= byUp && byLeft <= byCorner) return left;
  return byUp <= byCorner ? up : corner;
}
