import { inApp } from "./nativeApp";

/**
 * The apps' web views cannot show a PDF from a protected address, so each app listens for the file's path and
 * downloads and opens it itself: Android as `window.duomoPdf`, iOS as a WebKit message handler of the same name.
 * The shortlist export goes the same way through `duomoExport`, which hands the file to the system's share sheet.
 * A browser has neither.
 */
type PathListener = { postMessage(path: string): void };

declare global {
  /** The WebKit message handlers of the iOS app. Each bridge adds its own. */
  interface NativeHandlers {
    duomoPdf?: PathListener;
    duomoExport?: PathListener;
  }
  interface Window {
    duomoPdf?: PathListener;
    duomoExport?: PathListener;
    webkit?: { messageHandlers?: NativeHandlers };
  }
}

const pdfListener = () => window.duomoPdf ?? window.webkit?.messageHandlers?.duomoPdf;
const exportListener = () => window.duomoExport ?? window.webkit?.messageHandlers?.duomoExport;

/** True when an app took over the attachment at `path`. */
export function openInApp(path: string): boolean {
  return post(pdfListener(), path);
}

/** True when an app took over the export at `path`, one of the two `/listings/export?format=…` addresses. */
export function exportInApp(path: string): boolean {
  return post(exportListener(), path);
}

/** A blob link saves nothing in the apps' web views, so there the export needs an app that listens for it. */
export function canExport(): boolean {
  // The iOS app has no `duomoApp` listener, so its PDF listener is what tells it from a browser.
  return exportListener() !== undefined || (!inApp() && pdfListener() === undefined);
}

function post(listener: PathListener | undefined, path: string): boolean {
  if (!listener) return false;
  listener.postMessage(path);
  return true;
}
