"use client";

import { useState } from "react";
import { RANKS, SUIT_CHARS, SUIT_SYMBOLS, cardId, type CardId } from "@/lib/solver/spot";
import { PlayingCard } from "@/components/train/solver/PlayingCard";

const ENGINE_RANK_ORDER = RANKS.split(""); // A K Q ... 2

export function BoardPicker({ board, onChange }: { board: CardId[]; onChange: (b: CardId[]) => void }) {
  const [slot, setSlot] = useState<number | null>(null);
  const [rank, setRank] = useState<string | null>(null);

  const used = (id: CardId) => board.some((c, i) => c === id && i !== slot);

  function commit(r: string, suit: string) {
    if (slot === null) return;
    const next = [...board];
    next[slot] = cardId(r, suit);
    onChange(next.slice(0, 5));
    setSlot(null);
    setRank(null);
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {[0, 1, 2, 3, 4].map((i) => {
          const c = board[i];
          const active = slot === i;
          return (
            <button
              key={i}
              type="button"
              onClick={() => { setSlot(active ? null : i); setRank(null); }}
              aria-label={c === undefined ? `Choose card ${i + 1}` : `Change card ${i + 1}`}
              aria-pressed={active}
              className={`rounded-lg p-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-td-gold/60 ${active ? "ring-2 ring-td-gold" : ""}`}
            >
              {c !== undefined ? (
                <PlayingCard id={c} />
              ) : (
                <div className="flex h-[72px] w-[52px] items-center justify-center rounded-lg border-[1.5px] border-dashed border-td-border text-[11px] text-td-muted">+</div>
              )}
            </button>
          );
        })}
      </div>

      {slot !== null && (
        <div className="space-y-2 rounded-xl border border-td-border bg-td-surface2 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[1px] text-td-muted">
            {rank ? "Pick a suit" : "Pick a rank"}
          </p>
          {!rank ? (
            <div className="grid grid-cols-7 gap-1.5">
              {ENGINE_RANK_ORDER.map((r) => (
                <button key={r} type="button" onClick={() => setRank(r)} className="min-h-[44px] rounded-lg border border-td-border bg-td-surface font-mono text-[15px] font-bold text-td-cream focus-visible:outline focus-visible:outline-2 focus-visible:outline-td-gold/60">
                  {r === "T" ? "10" : r}
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {SUIT_CHARS.map((s, k) => {
                const id = cardId(rank, s);
                const red = k === 1 || k === 2;
                return (
                  <button
                    key={s}
                    type="button"
                    disabled={used(id)}
                    onClick={() => commit(rank, s)}
                    aria-label={`${rank === "T" ? "10" : rank} of ${["clubs", "diamonds", "hearts", "spades"][k]}`}
                    className={`min-h-[52px] rounded-lg border border-td-border bg-td-surface text-[24px] disabled:opacity-30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-td-gold/60 ${red ? "text-[#e0303f]" : "text-td-cream"}`}
                  >
                    {SUIT_SYMBOLS[k]}
                  </button>
                );
              })}
            </div>
          )}
          {rank && (
            <button type="button" onClick={() => setRank(null)} className="min-h-[44px] text-[13px] font-semibold text-td-gold">‹ Back to ranks</button>
          )}
        </div>
      )}
    </div>
  );
}
