import { useState } from "react";
import { PersonIcon } from "@/components/Icons";

/** The WCA picture of the signed-in user; a neutral person without a picture or when it cannot be loaded (e.g. offline). */
export function WcaAvatar({ sUrl, sClassName }: { sUrl: string | null | undefined; sClassName: string }) {
  const [sFailedUrl, setFailedUrl] = useState<string | null>(null);
  // Without an own picture the WCA sends its "missing_avatar" image, from a host the CSP does not allow.
  if (!sUrl || sUrl === sFailedUrl || sUrl.includes("missing_avatar"))
    return (
      <span data-testid="avatar-dummy" className={`${sClassName} flex shrink-0 items-center justify-center rounded-full bg-muted/25 text-muted`}>
        <PersonIcon width="60%" height="60%" />
      </span>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element -- external WCA avatar (no image optimisation needed for a thumbnail)
    <img src={sUrl} alt="" className={`${sClassName} shrink-0 rounded-full object-cover`} referrerPolicy="no-referrer" onError={() => setFailedUrl(sUrl)} />
  );
}
