import Link from "next/link";
import type { ReactNode } from "react";
import { STATIC_GRADIENT } from "@/lib/settings/gradient";
import { PageMain } from "@/components/shell/PageMain";

/** CubeTime's end screen of the export flow (gradient, message, "Take me home"); also used by the import. */
export function FlowResult({ sTitle, sDetail, sTestId, children }: { sTitle: string; sDetail: string | null; sTestId: string; children?: ReactNode }) {
  return (
    <PageMain sClassName="flex flex-col items-center justify-center gap-8 px-4" sTestId={sTestId}>
      {/* Always the static gradient here (as in CubeTime), whatever the Gradient setting; the theme preset's one. */}
      <div aria-hidden="true" className="absolute inset-0 opacity-65" style={{ background: `linear-gradient(to bottom right, var(--p-g1, ${STATIC_GRADIENT[0]}), var(--p-g2, ${STATIC_GRADIENT[1]}))` }} />
      <div role="status" className="relative flex flex-col items-center gap-2 text-center text-white">
        <p className="text-[22px] font-semibold">{sTitle}</p>
        {sDetail !== null && <p className="font-medium">{sDetail}</p>}
      </div>
      <Link href="/sessions" className="relative flex h-[44px] items-center rounded-lg bg-surface px-5 font-semibold shadow">
        Take me home
      </Link>
      {children}
    </PageMain>
  );
}
