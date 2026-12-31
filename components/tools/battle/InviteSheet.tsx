"use client";
import { useState, type ReactNode } from "react";
import { Modal } from "@/components/Modal";
import { QrCode } from "@/components/QrCode";
import { triggerHaptic } from "@/lib/platform/haptics";

interface InviteTool {
  id: "battle" | "playground" | "royale";
  sName: string;
}
const BATTLE: InviteTool = { id: "battle", sName: "Cube Battle" };

/** Link that opens the tool and joins the room (ToolsScreen's deep links; the Playground is part of the timer). */
const inviteUrl = (sOrigin: string, sTool: InviteTool["id"], sCode: string): string => (sTool === "playground" ? `${sOrigin}/?playground=${sCode}` : `${sOrigin}/tools?tool=${sTool}&room=${sCode}`);

/**
 * "Invite" in a room (Cube Battle, Playground, Battle royale): a QR code for friends at the same table, plus the link for the
 * share sheet (or the clipboard where there is none).
 */
export function InviteSheet({ sCode, tool = BATTLE, bOpen, onClose, children }: { sCode: string; tool?: InviteTool; children?: ReactNode; bOpen: boolean; onClose: () => void }) {
  const [sStatus, setStatus] = useState<string | null>(null);
  const sUrl = inviteUrl(typeof window === "undefined" ? "" : window.location.origin, tool.id, sCode);
  const bCanShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sUrl);
      triggerHaptic("confirm");
      setStatus("Link copied.");
    } catch (error: unknown) {
      setStatus(`Copy failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const share = async () => {
    try {
      await navigator.share({ title: tool.sName, text: `Join my ${tool.sName} room ${sCode} on Timeroni`, url: sUrl });
    } catch (error: unknown) {
      // Closing the share sheet rejects with AbortError: nothing to report.
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setStatus(`Share failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  };

  return (
    <Modal
      sTitle="Invite"
      bOpen={bOpen}
      onClose={() => {
        setStatus(null);
        onClose();
      }}
    >
      <div className="flex flex-col items-center gap-3" data-testid="cb-invite">
        <p className="text-center text-muted">Scan with the camera to join room <span className="font-mono font-bold text-fg">{sCode}</span>.</p>
        {bOpen && <QrCode sText={sUrl} sLabel={`QR code for room ${sCode}`} nSize={220} />}
        <p className="max-w-full truncate font-mono text-[13px] text-muted" data-testid="cb-invite-url">
          {sUrl}
        </p>
        {children}
        <div className="flex w-full gap-2">
          <button type="button" className="flex-1 rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold text-accent-text" onClick={() => void copy()}>
            Copy Link
          </button>
          {bCanShare && (
            <button type="button" className="flex-1 rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold text-accent-text" onClick={() => void share()}>
              Share Link
            </button>
          )}
        </div>
        {sStatus && (
          <p className="text-sm text-muted" role="status">
            {sStatus}
          </p>
        )}
      </div>
    </Modal>
  );
}
