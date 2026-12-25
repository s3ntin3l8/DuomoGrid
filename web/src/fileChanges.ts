import type { Attachment, DeskListing } from "./api";

/** One upload, rename or delete, as it changes a file list. Applying it twice changes nothing more. */
export type FileChange = (files: Attachment[]) => Attachment[];

/**
 * A list row carries no file list until its detail is read, and that read can be late or fail. The change still
 * shows. The count moves by what the change did, so it stays right while the list is only partly known.
 */
export function withFiles(row: DeskListing, change: FileChange): DeskListing {
  const known = row.attachments ?? [];
  const attachments = change(known);
  return { ...row, attachments, attachmentCount: row.attachmentCount + attachments.length - known.length };
}
