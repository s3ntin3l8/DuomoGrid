/**
 * The apps' web views cannot show a PDF from a protected address, so each app listens for the file's path and
 * downloads and opens it itself: Android as `window.duomoPdf`, iOS as a WebKit message handler of the same name.
 * A browser has neither.
 */
type PdfListener = { postMessage(path: string): void };

declare global {
  interface Window {
    duomoPdf?: PdfListener;
    webkit?: { messageHandlers?: { duomoPdf?: PdfListener } };
  }
}

/** True when an app took over the attachment at `path`. */
export function openInApp(path: string): boolean {
  const listener = window.duomoPdf ?? window.webkit?.messageHandlers?.duomoPdf;
  if (!listener) return false;
  listener.postMessage(path);
  return true;
}
