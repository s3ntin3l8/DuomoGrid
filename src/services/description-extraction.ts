import { createHash } from "node:crypto";
import { completeJson } from "../domain/ai.js";
import {
  descriptionDigest as digestDescription,
  extractDescriptionWithLlm as extractDescription,
} from "../domain/describe.js";

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export const descriptionDigest = digestDescription.bind(null, sha256);
export const extractDescriptionWithLlm = extractDescription.bind(null, { sha256, complete: completeJson });
