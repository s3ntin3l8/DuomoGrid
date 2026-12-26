import { useContext, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { ApiError, attachmentPath, removeAttachment, renameAttachment, type Attachment, type DeskListing } from "../api";
import type { FileChange } from "../fileChanges";
import { num, when } from "../format";
import { Lightbox } from "../Gallery";
import { say, t, type MessageKey } from "../i18n";
import { fetchCopy } from "../images";
import { openInApp } from "../nativeFiles";
import { DeskToken, StoredImage } from "../StoredImage";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Field } from "../ui/Field";
import { Failed } from "../ui/LoadState";
import { useSaveToast } from "../ui/Toast";
import { addUploads, dismissUpload, retryUpload, useUploads, type Upload } from "../uploads";

export type ChangeFiles = (change: FileChange) => void;

const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
/** How long a saved file's object URL lives, so the browser can finish taking it. */
const SAVE_MS = 60_000;

function size(bytes: number): string {
  if (bytes < 1_000_000) return `${num(Math.max(1, Math.round(bytes / 1000)))} kB`;
  return `${num(bytes / 1_000_000, 1)} MB`;
}

/** The action and the file, so that a screen reader can tell the buttons apart. */
function named(action: MessageKey, name: string): string {
  return t("files.named", { action: t(action), name });
}

/**
 * Fetches a document with the desk's authorization and saves it under its name. A plain link could not send the
 * token. Object URLs are released after a while, and at once when the screen goes.
 */
function useSaveFile(token: string) {
  const held = useRef(new Map<string, number>());
  const gone = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const urls = held.current;
    gone.current = controller;
    return () => {
      controller.abort();
      urls.forEach((timer, url) => {
        window.clearTimeout(timer);
        URL.revokeObjectURL(url);
      });
      urls.clear();
    };
  }, []);
  return async (path: string, name: string): Promise<boolean> => {
    const signal = gone.current!.signal;
    const blob = await fetchCopy(path, token, signal);
    // Left while it was loading: nothing to save and nothing to report.
    if (signal.aborted) return true;
    if (!blob) return false;
    const url = URL.createObjectURL(blob);
    held.current.set(
      url,
      window.setTimeout(() => {
        held.current.delete(url);
        URL.revokeObjectURL(url);
      }, SAVE_MS),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    return true;
  };
}

function UploadRow({ upload, listingId, token }: { upload: Upload; listingId: string; token: string }) {
  const { name } = upload.file;
  return (
    <li className="lp-file">
      <span className="lp-file-name">{name}</span>
      {upload.state === "failed" ? (
        <>
          <span className="lp-file-error" role="alert">
            {say(upload.error)}
          </span>
          <span className="lp-file-actions">
            <Button variant="quiet" aria-label={named("files.retry", name)} onClick={() => retryUpload(listingId, upload.key, token)}>
              {t("files.retry")}
            </Button>
            <Button variant="quiet" aria-label={named("files.dismiss", name)} onClick={() => dismissUpload(listingId, upload.key)}>
              {t("files.dismiss")}
            </Button>
          </span>
        </>
      ) : upload.state === "sending" ? (
        <progress max={1} value={upload.progress} aria-label={t("files.sending", { name })} />
      ) : (
        <span className="meta">{t("files.waiting")}</span>
      )}
    </li>
  );
}

function Actions({ file, onRename, onDelete }: { file: Attachment; onRename: () => void; onDelete: () => void }) {
  return (
    <>
      <Button variant="quiet" aria-label={named("files.rename", file.name)} onClick={onRename}>
        {t("files.rename")}
      </Button>
      <Button variant="quiet" aria-label={named("files.delete", file.name)} onClick={onDelete}>
        {t("files.delete")}
      </Button>
    </>
  );
}

/** The household's own photos and documents. They are apart from the portal's pictures and a re-save keeps them. */
export function Files({ row, onFiles }: { row: DeskListing; onFiles: ChangeFiles }) {
  const token = useContext(DeskToken);
  const toast = useSaveToast();
  const uploads = useUploads(row.id);
  const save = useSaveFile(token);
  /** It stays after closing, so that it can leave. */
  const [viewing, setViewing] = useState<{ index: number; open: boolean } | null>(null);
  /** How to load again each photo that did not come. */
  const [gone, setGone] = useState(new Map<string, () => void>());
  const lost = (id: string) => (retry: () => void) => setGone((held) => new Map(held).set(id, retry));
  const again = () => {
    gone.forEach((retry) => retry());
    setGone(new Map());
  };
  const [renaming, setRenaming] = useState<{ file: Attachment; name: string } | null>(null);
  const [deleting, setDeleting] = useState<Attachment | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const files = row.attachments ?? [];
  const photos = files.filter((file) => file.mime.startsWith("image/"));
  const documents = files.filter((file) => !file.mime.startsWith("image/"));
  const views = photos.map((file) => ({ url: "", copyPath: attachmentPath(row.id, file.id), caption: file.name }));

  function add(list: FileList | null) {
    // A file can arrive twice when a detail read overtook the upload's own answer.
    addUploads(row.id, token, Array.from(list ?? []), (added) =>
      onFiles((current) => [...current.filter((file) => file.id !== added.id), added]),
    );
  }

  const carriesFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

  function open(file: Attachment) {
    if (file.mime === "application/pdf" && openInApp(attachmentPath(row.id, file.id))) return;
    void save(attachmentPath(row.id, file.id), file.name).then((ok) => {
      if (!ok) toast.failed({ message: { key: "files.openFailed" }, retry: () => open(file) });
    });
  }

  function rename(file: Attachment, name: string) {
    void renameAttachment(token, row.id, file.id, name)
      .then((saved) => {
        onFiles((current) => current.map((item) => (item.id === saved.id ? saved : item)));
        toast.saved();
      })
      .catch(() => toast.failed({ retry: () => rename(file, name) }));
  }

  function submitRename(event: FormEvent) {
    event.preventDefault();
    if (!renaming) return;
    const name = renaming.name.trim();
    setRenaming(null);
    if (name && name !== renaming.file.name) rename(renaming.file, name);
  }

  function remove(file: Attachment) {
    setBusy(true);
    const removed = () => {
      onFiles((current) => current.filter((item) => item.id !== file.id));
      toast.done({ key: "files.deleted" });
    };
    void removeAttachment(token, row.id, file.id)
      .then(removed)
      .catch((reason: unknown) => {
        // Already gone, on another device or by an earlier try.
        if (reason instanceof ApiError && reason.status === 404) removed();
        else toast.failed({ retry: () => remove(file) });
      })
      .finally(() => {
        setBusy(false);
        setDeleting(null);
      });
  }

  const askRename = (file: Attachment) => setRenaming({ file, name: file.name });

  return (
    <section
      className={dragging ? "block lp-files dragging" : "block lp-files"}
      onDragOver={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        setDragging(false);
        add(event.dataTransfer.files);
      }}
    >
      <h3>{t("files.title")}</h3>
      <label className="lp-add">
        <span>{t("files.add")}</span>
        {/* No `capture`, so a phone offers both the camera and the library. */}
        <input
          type="file"
          multiple
          accept={ACCEPT}
          onChange={(event) => {
            add(event.target.files);
            event.target.value = "";
          }}
        />
      </label>
      <p className="meta lp-drop-hint">{t("files.dropHint")}</p>
      {uploads.length ? (
        <ul className="lp-file-list" aria-label={t("files.uploads")}>
          {uploads.map((upload) => (
            <UploadRow key={upload.key} upload={upload} listingId={row.id} token={token} />
          ))}
        </ul>
      ) : null}
      {row.attachments && !row.attachmentCount && !uploads.length ? <p className="meta">{t("files.empty")}</p> : null}
      {photos.length ? (
        <ul className="lp-photos" aria-label={t("files.photos")}>
          {photos.map((file, index) => (
            <li key={file.id}>
              <button type="button" className="shot" aria-label={file.name} onClick={(event) => {
                // The viewer gives the focus back to whatever had it, and a click does not focus a button everywhere.
                event.currentTarget.focus();
                setViewing({ index, open: true });
              }}>
                <StoredImage copyPath={views[index].copyPath} url="" alt="" goneText={t("files.gone")} onGone={lost(file.id)} />
              </button>
              <span className="lp-file-name">{file.name}</span>
              <span className="lp-file-actions">
                <Actions file={file} onRename={() => askRename(file)} onDelete={() => setDeleting(file)} />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {documents.length ? (
        <ul className="lp-file-list" aria-label={t("files.documents")}>
          {documents.map((file) => (
            <li key={file.id} className="lp-file">
              <span className="lp-file-name">{file.name}</span>
              <span className="meta">
                {size(file.bytes)} · {when(file.createdAt)}
              </span>
              <span className="lp-file-actions">
                <Button variant="quiet" aria-label={named("files.open", file.name)} onClick={() => open(file)}>
                  {t("files.open")}
                </Button>
                <Actions file={file} onRename={() => askRename(file)} onDelete={() => setDeleting(file)} />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {/* One box outside the thumbnails: a button cannot hold another. */}
      {photos.some((file) => gone.has(file.id)) ? <Failed compact title={t("files.gone")} onRetry={again} /> : null}
      {viewing && views[viewing.index] ? (
        <Lightbox
          open={{ list: views, index: viewing.index }}
          shown={viewing.open}
          onClose={() => setViewing((current) => current && { ...current, open: false })}
          onStep={(by) => setViewing((current) => current && { ...current, index: (current.index + by + views.length) % views.length })}
        />
      ) : null}
      <Dialog
        open={renaming != null}
        onOpenChange={(next) => {
          if (!next) setRenaming(null);
        }}
        title={t("files.rename")}
      >
        <form className="lp-rename" onSubmit={submitRename}>
          <Field
            label={t("files.name")}
            maxLength={120}
            required
            value={renaming?.name ?? ""}
            onChange={(event) => {
              const name = event.target.value;
              setRenaming((current) => (current ? { ...current, name } : current));
            }}
          />
          <div className="ui-dialog-actions">
            <Button variant="quiet" onClick={() => setRenaming(null)}>
              {t("files.cancel")}
            </Button>
            <Button type="submit">{t("files.save")}</Button>
          </div>
        </form>
      </Dialog>
      <Dialog
        open={deleting != null}
        onOpenChange={(next) => {
          if (!next) setDeleting(null);
        }}
        title={t("files.deleteConfirm", { name: deleting?.name ?? "" })}
        description={t("files.deleteNote")}
        actions={
          <>
            <Button variant="quiet" disabled={busy} onClick={() => setDeleting(null)}>
              {t("files.cancel")}
            </Button>
            <Button variant="danger" disabled={busy} aria-busy={busy || undefined} onClick={() => deleting && remove(deleting)}>
              {t("files.delete")}
            </Button>
          </>
        }
      />
    </section>
  );
}
