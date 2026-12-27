import type { Dispatch, SetStateAction } from "react";
import type { DeskListing, Heritage } from "./api";
import { usePointLookup } from "./usePointLookup";

const FAILED: Heritage = { status: "failed", items: [], checkedAt: null };

/** Fills in the heritage lookup of the listing on show. See `usePointLookup`. */
export function useHeritage(row: DeskListing | null, token: string, setRows: Dispatch<SetStateAction<DeskListing[]>>) {
  usePointLookup("heritage", FAILED, row, token, setRows);
}
