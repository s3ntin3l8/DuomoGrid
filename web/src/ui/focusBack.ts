/**
 * Gives the focus back to what opened an overlay. Without an opener, as after a link, it goes to the page's heading.
 * An opener that has left the page gets nothing.
 */
export function focusBack(opener: HTMLElement | null | undefined): void {
  if (opener && opener !== document.body) {
    if (opener.isConnected) opener.focus();
    return;
  }
  const heading = document.querySelector<HTMLElement>("main h1, main h2");
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus();
}
