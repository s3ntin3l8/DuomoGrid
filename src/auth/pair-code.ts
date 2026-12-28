import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const PAIR_CODE_TTL_MS = 5 * 60 * 1000;

const digest = (code: string) => createHash("sha256").update(code).digest();

/**
 * The one code that may be claimed for the ingest token. It is held in memory only, as its hash, so a restart
 * ends it. `claim` is synchronous on purpose: two claims that arrive together cannot both pass.
 */
export function createPairCodes() {
  let held: { hash: Buffer; expiresAt: number } | null = null;
  return {
    /** A new code, which ends the one before. */
    create(): { code: string; expiresAt: string } {
      const code = randomBytes(32).toString("base64url");
      const expiresAt = Date.now() + PAIR_CODE_TTL_MS;
      held = { hash: digest(code), expiresAt };
      return { code, expiresAt: new Date(expiresAt).toISOString() };
    },
    /** True once, for the held code, before it expires. A wrong guess leaves the code in place. */
    claim(code: string): boolean {
      if (!held || Date.now() >= held.expiresAt || !timingSafeEqual(digest(code), held.hash)) return false;
      held = null;
      return true;
    },
  };
}
