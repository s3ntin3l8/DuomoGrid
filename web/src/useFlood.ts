import type { Dispatch, SetStateAction } from "react";
import type { DeskListing, Flood } from "./api";
import { usePointLookup } from "./usePointLookup";

const FAILED: Flood = { status: "failed", likelihood: null, checkedAt: null };

/** Fills in the flood lookup of the listing on show. See `usePointLookup`. */
export function useFlood(row: DeskListing | null, token: string, setRows: Dispatch<SetStateAction<DeskListing[]>>) {
  usePointLookup("flood", FAILED, row, token, setRows);
}
