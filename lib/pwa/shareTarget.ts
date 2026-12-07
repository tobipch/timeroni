/**
 * "Share to Timeroni" (Android share sheet, manifest share_target). The share is a POST to
 * S_SHARE_ACTION; the service worker keeps the file in its own cache and redirects to the import page,
 * which takes it from there (the app has no server-side upload).
 */
export const S_SHARE_ACTION = "/import/share";
export const S_SHARE_FIELD = "file";
export const S_SHARE_CACHE = "share-inbox";
export const S_SHARE_ENTRY = "/import/shared-file";
export const S_SHARE_PARAM = "shared";

/** The shared file, removed from the inbox; null when there is none (any more). */
export async function takeSharedFile(): Promise<File | null> {
  const cache = await caches.open(S_SHARE_CACHE);
  const response = await cache.match(S_SHARE_ENTRY);
  if (!response) return null;
  await cache.delete(S_SHARE_ENTRY);
  const sName = decodeURIComponent(response.headers.get("x-file-name") ?? "Shared file");
  return new File([await response.blob()], sName);
}
