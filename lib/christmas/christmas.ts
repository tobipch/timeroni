/*
 * Christmas popup: shown once per device and year on 25 December, in the device's local time. The last year
 * it was shown stays on the device (not synced).
 */
const S_KEY = "timeroni.christmas";

function isChristmas(date: Date): boolean {
  return date.getMonth() === 11 && date.getDate() === 25;
}

/** Last year the popup was shown on this device, 0 = never. Infinity when storage is blocked: it would come back on every start. */
function shownYear(): number {
  try {
    return Number(localStorage.getItem(S_KEY) ?? 0) || 0;
  } catch (error: unknown) {
    console.warn("Christmas popup: last year not readable", error);
    return Infinity;
  }
}

export function isChristmasDue(date: Date): boolean {
  return isChristmas(date) && shownYear() < date.getFullYear();
}

export function markChristmasShown(date: Date): void {
  try {
    localStorage.setItem(S_KEY, String(date.getFullYear()));
  } catch (error: unknown) {
    // Full storage: the popup may come once more today, nothing else.
    console.warn("Christmas popup: year not saved", error);
  }
}
