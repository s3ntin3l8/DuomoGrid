/** Limits and checks for the household's own files. */
export const ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;
export const LISTING_ATTACHMENTS_MAX_BYTES = 250 * 1024 * 1024;
const NAME_MAX = 120;

const startsWith = (head: Buffer, bytes: number[], at = 0) => bytes.every((byte, i) => head[at + i] === byte);
const ascii = (text: string) => [...Buffer.from(text, "ascii")];

const SIGNATURES: Record<string, (head: Buffer) => boolean> = {
  "application/pdf": (head) => startsWith(head, ascii("%PDF-")),
  "image/jpeg": (head) => startsWith(head, [0xff, 0xd8, 0xff]),
  "image/png": (head) => startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  "image/webp": (head) => startsWith(head, ascii("RIFF")) && startsWith(head, ascii("WEBP"), 8),
};

export const ATTACHMENT_TYPES = Object.keys(SIGNATURES);
/** How many leading bytes settle every signature. */
export const SIGNATURE_BYTES = 12;

export function matchesType(mime: string, head: Buffer): boolean {
  return Object.hasOwn(SIGNATURES, mime) && SIGNATURES[mime](head);
}

/** A display name without control characters or path separators, or null when nothing is left. */
export function cleanName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // \p{Cs} is a lone surrogate, which no header can carry.
  const name = [...value.replace(/[\p{Cc}\p{Cs}/\\]/gu, "").trim()].slice(0, NAME_MAX).join("").trim();
  return name || null;
}

/** RFC 6266: an ASCII fallback, and the real name as an RFC 5987 `filename*`. */
export function contentDisposition(mime: string, name: string): string {
  const type = mime.startsWith("image/") ? "inline" : "attachment";
  const fallback = name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${type}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
