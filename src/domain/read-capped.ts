const MAX_BYTES = 5 * 1024 * 1024;

/** The body of an outside service's answer, which is not read past 5 MB. */
export async function readCapped(response: Response, service: string): Promise<string> {
  if (!response.body) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    // Leaving the loop cancels the download.
    if (size > MAX_BYTES) throw new Error(`${service} answer is too large.`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
