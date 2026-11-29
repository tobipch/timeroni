"use client";
import { useState } from "react";
import { Modal } from "@/components/Modal";

interface Props {
  bOpen: boolean;
  sInitial: string;
  onSave: (sComment: string) => void;
  onClose: () => void;
}

export const N_COMMENT_MAX = 500;

export function CommentDialog({ bOpen, sInitial, onSave, onClose }: Props) {
  return (
    <Modal sTitle="Comment" bOpen={bOpen} onClose={onClose}>
      {/* Remount on open so the draft starts from the saved comment. */}
      {bOpen && <CommentForm sInitial={sInitial} onSave={onSave} onClose={onClose} />}
    </Modal>
  );
}

function CommentForm({ sInitial, onSave, onClose }: Omit<Props, "bOpen">) {
  const [sDraft, setDraft] = useState(sInitial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(sDraft);
        onClose();
      }}
    >
      <textarea
        autoFocus
        aria-label="Comment"
        maxLength={N_COMMENT_MAX}
        rows={4}
        className="w-full resize-none rounded-lg bg-surface-2 p-3 text-base select-text"
        value={sDraft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" className="rounded-lg px-4 py-2" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="rounded-lg bg-accent px-4 py-2 font-semibold text-white">
          Save
        </button>
      </div>
    </form>
  );
}
