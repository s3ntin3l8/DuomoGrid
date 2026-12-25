import type { ReactNode } from "react";
import type { DeskListing } from "../api";
import { Events, type EventActions } from "./Events";
import { Files, type ChangeFiles } from "./Files";

/** Viewings and deadlines, then the household's own files. The viewing checklist joins them once the desk has it. */
export function visitTab(row: DeskListing, onFiles: ChangeFiles, events: EventActions | undefined, onVisit: () => void): ReactNode {
  return (
    <>
      {events ? <Events row={row} actions={events} onVisit={onVisit} /> : null}
      <Files row={row} onFiles={onFiles} />
    </>
  );
}
