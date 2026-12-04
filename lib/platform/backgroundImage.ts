/**
 * Background image (user request, as csTimer): one picture behind the timer, kept on this device only
 * (not synced, not exported). It lives in its own small IndexedDB database so the solve database and
 * its schema versions stay untouched. Photos are scaled down to at most N_BG_MAX_PX and stored as JPEG.
 */

const S_DB = "timeroni-media";
const S_STORE = "files";
const S_KEY = "background";
/** Longest side of the stored picture (sharp on large phones and laptops, ~0.3-0.8 MB). */
export const N_BG_MAX_PX = 2048;
/** Larger files are refused before decoding (a phone photo is 2-12 MB). */
export const N_BG_FILE_MAX_BYTES = 40 * 1024 * 1024;

const A_LISTENERS = new Set<() => void>();
let nVersion = 0;

/** Changes of the stored picture in this tab (the layer re-reads it). */
export function subscribeBackground(listener: () => void): () => void {
  A_LISTENERS.add(listener);
  return () => A_LISTENERS.delete(listener);
}
export const backgroundVersion = (): number => nVersion;
function notify(): void {
  nVersion++;
  for (const listener of A_LISTENERS) listener();
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(S_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(S_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB not available"));
  });
}

async function run<T>(sMode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(S_STORE, sMode);
      const request = fn(tx.objectStore(S_STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
    });
  } finally {
    db.close();
  }
}

/**
 * Stored as bytes + type, not as a Blob: WebKit (Safari, also older iOS) fails the whole transaction when a
 * Blob is put into IndexedDB in some contexts; an ArrayBuffer works everywhere.
 */
interface StoredPicture {
  sType: string;
  data: ArrayBuffer;
}

function isStoredPicture(value: unknown): value is StoredPicture {
  return typeof value === "object" && value !== null && "data" in value && value.data instanceof ArrayBuffer && "sType" in value && typeof value.sType === "string";
}

export async function loadBackground(): Promise<Blob | null> {
  const value: unknown = await run("readonly", (store) => store.get(S_KEY));
  if (isStoredPicture(value)) return new Blob([value.data], { type: value.sType });
  return value instanceof Blob ? value : null;
}

export async function saveBackground(blob: Blob): Promise<void> {
  const picture: StoredPicture = { sType: blob.type || "image/jpeg", data: await blob.arrayBuffer() };
  await run("readwrite", (store) => store.put(picture, S_KEY));
  notify();
}

export async function clearBackground(): Promise<void> {
  await run("readwrite", (store) => store.delete(S_KEY));
  notify();
}

export type PrepareProblem = "type" | "size" | "decode";

/** Size of the stored picture: the longest side at most nMax, never enlarged. */
export function scaledSize(nWidth: number, nHeight: number, nMax: number = N_BG_MAX_PX): { nWidth: number; nHeight: number } {
  const nScale = Math.min(1, nMax / Math.max(nWidth, nHeight, 1));
  return { nWidth: Math.max(1, Math.round(nWidth * nScale)), nHeight: Math.max(1, Math.round(nHeight * nScale)) };
}

/** Checks a chosen file before it is decoded. */
export function checkFile(file: { type: string; size: number }): PrepareProblem | null {
  if (!file.type.startsWith("image/")) return "type";
  if (file.size > N_BG_FILE_MAX_BYTES) return "size";
  return null;
}

/** Decodes a photo (EXIF rotation applied), scales it down and encodes it as JPEG. */
export async function prepareBackground(file: File): Promise<{ bOk: true; blob: Blob } | { bOk: false; problem: PrepareProblem }> {
  const problem = checkFile(file);
  if (problem) return { bOk: false, problem };
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (cause: unknown) {
    // Formats the browser cannot decode (HEIC outside Safari, broken files).
    console.warn("Background image not readable:", cause);
    return { bOk: false, problem: "decode" };
  }
  const { nWidth, nHeight } = scaledSize(bitmap.width, bitmap.height);
  const elCanvas = document.createElement("canvas");
  elCanvas.width = nWidth;
  elCanvas.height = nHeight;
  elCanvas.getContext("2d")?.drawImage(bitmap, 0, 0, nWidth, nHeight);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => elCanvas.toBlob(resolve, "image/jpeg", 0.85));
  return blob ? { bOk: true, blob } : { bOk: false, problem: "decode" };
}
