/**
 * The Android app's WebView cannot show or save a PDF, so the app listens for the file's path and downloads and
 * opens it itself. A browser has no such listener.
 */
declare global {
  interface Window {
    duomoPdf?: { postMessage(path: string): void };
  }
}

/** True when the app took over the attachment at `path`. */
export function openInApp(path: string): boolean {
  if (!window.duomoPdf) return false;
  window.duomoPdf.postMessage(path);
  return true;
}
