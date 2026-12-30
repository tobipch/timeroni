/** Long computations on the main thread give way to input and rendering after this long at a time. */
const N_SLICE_MS = 12;
const N_CHECK_ITEMS = 50;

/** Lets waiting input and rendering through. */
export function nextTask(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  return scheduler?.yield ? scheduler.yield() : new Promise((resolve) => setTimeout(resolve, 0));
}

/** for ... of in short slices (not inside an IndexedDB transaction: it would end while waiting). */
export async function forEachSliced<T>(aItems: readonly T[], fn: (item: T) => void): Promise<void> {
  let nSliceStart = performance.now();
  for (const [i, item] of aItems.entries()) {
    if (i % N_CHECK_ITEMS === 0 && performance.now() - nSliceStart > N_SLICE_MS) {
      await nextTask();
      nSliceStart = performance.now();
    }
    fn(item);
  }
}
