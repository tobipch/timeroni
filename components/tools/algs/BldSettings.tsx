"use client";
import { useState, useSyncExternalStore } from "react";
import { ChevronRightIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { M_SPEFFZ } from "@/lib/algs/bld";
import { A_CORNER_BUFFERS, A_EDGE_BUFFERS, BLD_DEFAULTS, bufferOrder, N_LETTER_MAX, type BldTrainer } from "@/lib/algs/bldScheme";
import { getServerSettings, getSettings, subscribeSettings, updateSettings } from "@/lib/settings/settings";

/* Buffers and letters of the 3BLD sets (Alg Trainer), as in the user's Algfolded: a sheet below the set list. */

/** The stickers of each face as seen from outside, "" = the center. */
const A_FACES: readonly (readonly [string, string])[] = [
  ["U", "UBL UB UBR UL  UR UFL UF UFR"],
  ["L", "LUB LU LUF LB  LF LDB LD LDF"],
  ["F", "FUL FU FUR FL  FR FDL FD FDR"],
  ["R", "RUF RU RUB RF  RB RDF RD RDB"],
  ["B", "BUR BU BUL BR  BL BDR BD BDL"],
  ["D", "DFL DF DFR DL  DR DBL DB DBR"],
];
const M_FACE_NAME: Record<string, string> = { U: "Top", L: "Left", F: "Front", R: "Right", B: "Back", D: "Bottom" };

function OrderList({ sTitle, aOrder, onChange }: { sTitle: string; aOrder: string[]; onChange: (a: string[]) => void }) {
  const move = (n: number, nBy: number) => {
    const next = [...aOrder];
    [next[n], next[n + nBy]] = [next[n + nBy] as string, next[n] as string];
    onChange(next);
  };
  const S_STEP = "grid h-11 w-11 place-items-center text-accent-text disabled:opacity-25";
  return (
    <section className="flex min-w-0 flex-1 flex-col gap-1" aria-label={sTitle}>
      <h3 className="text-[13px] font-medium text-muted">{sTitle.toUpperCase()}</h3>
      <ol className="flex flex-col gap-1">
        {aOrder.map((s, i) => (
          <li key={s} className="flex items-center rounded-lg bg-surface-2 pl-3">
            <b className="flex-1 font-mono">{s}</b>
            <button type="button" aria-label={`${s} up`} className={S_STEP} disabled={i === 0} onClick={() => move(i, -1)}>
              <ChevronRightIcon width="16" height="16" className="-rotate-90" />
            </button>
            <button type="button" aria-label={`${s} down`} className={S_STEP} disabled={i === aOrder.length - 1} onClick={() => move(i, 1)}>
              <ChevronRightIcon width="16" height="16" className="rotate-90" />
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function BldSettings() {
  const [bOpen, setOpen] = useState(false);
  const bld = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings).bldTrainer;
  const change = (patch: Partial<BldTrainer>) => updateSettings({ bldTrainer: { ...bld, ...patch } });
  const aCorners = bufferOrder(bld.aCorners, A_CORNER_BUFFERS);
  const aEdges = bufferOrder(bld.aEdges, A_EDGE_BUFFERS);
  const setLetter = (s: string, sTyped: string) => {
    const sLetter = sTyped.trim().toUpperCase().slice(0, N_LETTER_MAX);
    const mLetters = Object.fromEntries(Object.entries(bld.mLetters).filter(([sKey]) => sKey !== s));
    change({ mLetters: sLetter && sLetter !== M_SPEFFZ[s] ? { ...mLetters, [s]: sLetter } : mLetters });
  };
  return (
    <>
      <button type="button" className="mt-2 flex min-h-12 items-center justify-between rounded-xl bg-surface px-4 text-left font-medium" onClick={() => setOpen(true)}>
        Buffers and letters
        <ChevronRightIcon width="16" height="16" className="text-muted" />
      </button>
      <Modal sTitle="Buffers and letters" bOpen={bOpen} onClose={() => setOpen(false)} bSheet>
        <div className="flex flex-col gap-4" data-testid="bld-settings">
          <p className="text-sm text-muted">A case is listed under its first buffer in this order.</p>
          <div className="flex gap-3">
            <OrderList sTitle="Corners" aOrder={aCorners} onChange={(a) => change({ aCorners: a })} />
            <OrderList sTitle="Edges" aOrder={aEdges} onChange={(a) => change({ aEdges: a })} />
          </div>
          <div>
            <h3 className="text-[13px] font-medium text-muted">LETTERS</h3>
            <p className="text-sm text-muted">Speffz unless you type your own. Clear a field to get its Speffz letter back.</p>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-4">
            {A_FACES.map(([sFace, sStickers]) => (
              <section key={sFace} aria-label={M_FACE_NAME[sFace]}>
                <h4 className="mb-1 text-sm font-semibold">{M_FACE_NAME[sFace]}</h4>
                <div className="grid grid-cols-3 gap-1">
                  {sStickers.split(" ").map((s) =>
                    s === "" ? (
                      <span key="center" className="grid place-items-center text-muted" aria-hidden="true">
                        {sFace}
                      </span>
                    ) : (
                      <LetterField key={`${s}${bld.mLetters[s] ?? ""}`} sSticker={s} sLetter={bld.mLetters[s] ?? (M_SPEFFZ[s] as string)} onSave={(sTyped) => setLetter(s, sTyped)} />
                    ),
                  )}
                </div>
              </section>
            ))}
          </div>
          <button type="button" className="rounded-xl bg-surface-2 py-3 font-semibold disabled:opacity-40" disabled={bld.aCorners.length + bld.aEdges.length + Object.keys(bld.mLetters).length === 0} onClick={() => updateSettings({ bldTrainer: BLD_DEFAULTS })}>
            Reset to default
          </button>
        </div>
      </Modal>
    </>
  );
}

/** Saved when the field is left (or Enter), so that clearing it to type another letter is possible. */
function LetterField({ sSticker, sLetter, onSave }: { sSticker: string; sLetter: string; onSave: (sTyped: string) => void }) {
  const [sTyped, setTyped] = useState(sLetter);
  const save = () => {
    if (sTyped.trim() === "") setTyped(M_SPEFFZ[sSticker] as string);
    if (sTyped !== sLetter) onSave(sTyped);
  };
  return (
    <input
      aria-label={`Letter of ${sSticker}`}
      className="h-11 w-full min-w-0 rounded-lg bg-surface-2 text-center text-base font-semibold uppercase"
      value={sTyped}
      maxLength={N_LETTER_MAX}
      onChange={(e) => setTyped(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      autoComplete="off"
      autoCapitalize="characters"
      spellCheck={false}
    />
  );
}
