/** A file to hand to the user (export). */
export interface SavedFile {
  sName: string;
  sMime: string;
  data: Uint8Array;
}

export type SaveResult = "saved" | "cancelled";

/**
 * The share sheet refused to open because the tap that started the work is too long ago (iOS Safari and
 * Chrome allow it only right after a tap; building a large export or an image takes longer). The files
 * are ready: `share()` must be called straight from a new tap (a "Save" button), where it is allowed.
 */
export class ShareNeedsTapError extends Error {
  readonly share: () => Promise<SaveResult>;
  constructor(share: () => Promise<SaveResult>) {
    super("The files are ready. Tap to save them.");
    this.name = "ShareNeedsTapError";
    this.share = share;
  }
}

async function share(aShareFiles: File[]): Promise<SaveResult> {
  try {
    await navigator.share({ files: aShareFiles });
    return "saved";
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    throw error;
  }
}

function toFile(file: SavedFile): File {
  // Copy into a plain ArrayBuffer (a Uint8Array may view a larger or shared buffer).
  return new File([file.data.slice().buffer], file.sName, { type: file.sMime });
}

/**
 * Gives files to the user. On touch devices that can share files (iOS, Android; also an installed
 * PWA, where downloads are unreliable) the share sheet opens ("Save to Files"); elsewhere every
 * file is downloaded. Closing the share sheet counts as cancelled, not as an error.
 */
export async function saveFiles(aFiles: readonly SavedFile[]): Promise<SaveResult> {
  const aShareFiles = aFiles.map(toFile);
  const bTouch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  if (bTouch && typeof navigator.canShare === "function" && navigator.canShare({ files: aShareFiles })) {
    try {
      return await share(aShareFiles);
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === "NotAllowedError") throw new ShareNeedsTapError(() => share(aShareFiles));
      throw error;
    }
  }
  for (const file of aShareFiles) {
    const sUrl = URL.createObjectURL(file);
    const elLink = document.createElement("a");
    elLink.href = sUrl;
    elLink.download = file.name;
    document.body.append(elLink);
    elLink.click();
    elLink.remove();
    // Revoked later: some browsers start the download asynchronously.
    window.setTimeout(() => URL.revokeObjectURL(sUrl), 60_000);
  }
  return "saved";
}
