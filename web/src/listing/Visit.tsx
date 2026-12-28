import type { ReactNode } from "react";
import type { DeskListing } from "../api";
import type { ChecklistApi } from "../checklist";
import { Checklist } from "./Checklist";
import { Events, type EventActions } from "./Events";
import { Files, type ChangeFiles } from "./Files";

/** Viewings and deadlines, the questions for the agent, the viewing checklist, then the household's own files. */
export function visitTab(
  row: DeskListing,
  onFiles: ChangeFiles,
  events: EventActions | undefined,
  onVisit: () => void,
  checklist: ChecklistApi | undefined,
  questions: ReactNode,
  onFillNotes?: (opener: HTMLElement) => void,
): ReactNode {
  return (
    <>
      {events ? <Events row={row} actions={events} onVisit={onVisit} /> : null}
      {questions}
      {checklist ? <Checklist key={row.id} listingId={row.id} api={checklist} onFill={onFillNotes} /> : null}
      <Files row={row} onFiles={onFiles} />
    </>
  );
}
