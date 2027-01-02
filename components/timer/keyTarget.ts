/** Who gets a key: an entry field or an open dialog keeps it, otherwise the timer screen may use it. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

export function isModalOpen(): boolean {
  return document.querySelector("dialog[open], [aria-modal='true']") !== null;
}
