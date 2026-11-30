import Link from "next/link";

/** CubeTime's end screen of the export flow (gradient, message, "Take me home"); also used by the import. */
export function FlowResult({ sTitle, sDetail, sTestId }: { sTitle: string; sDetail: string | null; sTestId: string }) {
  return (
    <main className="page-pad relative flex h-dvh flex-col items-center justify-center gap-8 px-4" data-testid={sTestId}>
      <div aria-hidden="true" className="absolute inset-0 bg-linear-to-br from-gradient-from to-gradient-to opacity-65" />
      <div role="status" className="relative flex flex-col items-center gap-2 text-center text-white">
        <p className="text-[22px] font-semibold">{sTitle}</p>
        {sDetail !== null && <p className="font-medium">{sDetail}</p>}
      </div>
      <Link href="/sessions" className="relative flex h-[44px] items-center rounded-lg bg-surface px-5 font-semibold shadow">
        Take me home
      </Link>
    </main>
  );
}
