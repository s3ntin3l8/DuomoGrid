import type { Dispatch, SetStateAction } from "react";
import type { Broadband, DeskListing } from "./api";
import { usePointLookup } from "./usePointLookup";

const FAILED: Broadband = { status: "failed", shares: null, dataDate: null, checkedAt: null };

/** Fills in the broadband lookup of the listing on show. See `usePointLookup`. */
export function useBroadband(row: DeskListing | null, token: string, setRows: Dispatch<SetStateAction<DeskListing[]>>) {
  usePointLookup("broadband", FAILED, row, token, setRows);
}
