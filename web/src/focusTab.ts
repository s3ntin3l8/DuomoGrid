/** Puts the keyboard on the shortlist's status tabs, for a control that is about to go. */
export function focusTab() {
  document.querySelector<HTMLElement>('.sl-tabs [role="tab"][aria-selected="true"]')?.focus();
}
