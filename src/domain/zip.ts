/**
 * Read one entry out of a zip archive, without a dependency. Only stored (uncompressed) and
 * deflated entries are handled, which is what the published feeds use.
 */

/**
 * The bytes of the first entry whose name matches, or null when none does. Throws for something
 * that is not a readable zip. `maxBytes` caps what a deflated entry may inflate to.
 */
export async function readZipEntry(
  bytes: Uint8Array,
  matches: (name: string) => boolean,
  maxBytes?: number,
): Promise<Uint8Array | null> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The end-of-central-directory record sits in the last 22 bytes, plus a comment length.
  let eocd = -1;
  for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65_557); offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error("The answer is not a zip file.");
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  for (let index = 0; index < count; index += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new Error("The zip is malformed.");
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    if (matches(name)) {
      const localNameLength = view.getUint16(localOffset + 26, true);
      const localExtraLength = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      const data = bytes.subarray(dataStart, dataStart + compressedSize);
      if (method === 0) return data;
      if (method === 8) return inflate(data, maxBytes);
      throw new Error(`The zip uses an unsupported compression (${method}).`);
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

/** Inflate a raw deflate stream. Node's zlib is the only way to do this without a dependency. */
async function inflate(data: Uint8Array, maxBytes: number | undefined): Promise<Uint8Array> {
  const { inflateRaw } = await import("node:zlib");
  const { promisify } = await import("node:util");
  const run = promisify(inflateRaw);
  const result = (await run(data, maxBytes ? { maxOutputLength: maxBytes } : {})) as Buffer;
  return new Uint8Array(result);
}
