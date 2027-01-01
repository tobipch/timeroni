"use client";
import { signIn } from "next-auth/react";
import { useState } from "react";
import { Modal } from "@/components/Modal";
import { S_BIG_BUTTON } from "@/components/tools/play/parts";

/** Somebody's friend link on a device without an account. */
export function LinkSignIn({ sCode, onClose }: { sCode: string; onClose: () => void }) {
  const [sError, setError] = useState<string | null>(null);
  const onSignIn = () => {
    setError(null);
    signIn("wca", { redirectTo: `/?friend=${sCode}` }).catch((cause: unknown) => setError(`Sign-in failed: ${cause instanceof Error ? cause.message : String(cause)}`));
  };
  return (
    <Modal bSheet sTitle="Somebody wants to be friends" bOpen onClose={onClose}>
      <div className="flex flex-col gap-4" data-testid="friends-sign-in">
        <p className="text-muted">Friends see who is online, their PBs, and can race each other. Both need to be signed in with WCA.</p>
        <button type="button" className={S_BIG_BUTTON} onClick={onSignIn}>
          Sign in with WCA
        </button>
        {sError && (
          <p className="rounded-lg bg-holding/15 px-3 py-2 text-sm" role="alert">
            {sError}
          </p>
        )}
      </div>
    </Modal>
  );
}
