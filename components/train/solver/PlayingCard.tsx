"use client";

import { cardLabel, cardRankChar, SUIT_SYMBOLS, cardSuit, isRedCard, type CardId } from "@/lib/solver/spot";

export function PlayingCard({ id, size = "md" }: { id: CardId; size?: "sm" | "md" }) {
  const dims = size === "sm" ? "h-[54px] w-[40px]" : "h-[72px] w-[52px]";
  const rank = cardRankChar(id) === "T" ? "10" : cardRankChar(id);
  return (
    <div
      role="img"
      aria-label={cardLabel(id)}
      className={`${dims} flex flex-col items-center justify-center rounded-lg bg-[#f4f4f5] font-mono font-bold ${
        isRedCard(id) ? "text-[#c81e2e]" : "text-[#111]"
      }`}
    >
      <span className={size === "sm" ? "text-[16px] leading-none" : "text-[21px] leading-none"}>{rank}</span>
      <span className={size === "sm" ? "text-[15px] leading-[1.1]" : "text-[20px] leading-[1.1]"}>{SUIT_SYMBOLS[cardSuit(id)]}</span>
    </div>
  );
}
