/** Longest side a photo keeps. A larger one is scaled down before it is uploaded. */
export const PHOTO_MAX_SIDE = 2560;
const QUALITY = 0.85;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

export type Prepared = { body: Blob; name: string; type: string };

/**
 * A large photo becomes a smaller JPEG, turned as the camera held it. Drawing it anew also drops its metadata,
 * the location included. Anything else, and a file the browser cannot decode, is sent as it is.
 */
export async function preparePhoto(file: File): Promise<Prepared> {
  const original: Prepared = { body: file, name: file.name, type: file.type };
  if (!PHOTO_TYPES.includes(file.type) || typeof createImageBitmap !== "function") return original;
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height);
    if (scale >= 1) return original;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return original;
    // JPEG has no transparency, which would otherwise turn black.
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const body = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    if (!body) return original;
    return { body, name: `${file.name.replace(/\.[^.]*$/, "")}.jpg`, type: "image/jpeg" };
  } catch {
    return original;
  } finally {
    bitmap?.close();
  }
}
