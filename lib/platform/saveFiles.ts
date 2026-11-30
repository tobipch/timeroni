/** A file to hand to the user (export). */
export interface SavedFile {
  sName: string;
  sMime: string;
  data: Uint8Array;
}

export type SaveResult = "saved" | "cancelled";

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
      await navigator.share({ files: aShareFiles });
      return "saved";
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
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
