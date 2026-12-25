import type { ReactNode } from "react";
import type { DeskListing } from "../api";
import { Files, type ChangeFiles } from "./Files";

/** Viewings and deadlines and the viewing checklist join the household's own files here once the desk has them. */
export function visitTab(row: DeskListing, onFiles: ChangeFiles): ReactNode {
  return <Files row={row} onFiles={onFiles} />;
}
