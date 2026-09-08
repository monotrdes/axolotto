"use client";

import React, { useMemo } from "react";
import Image from "next/image";
import { LOTERIA_EMOJI, CARD_IMAGE } from "./LoteriaCard";
import type { CardHistoryEntry } from "./CalledCardsHistory";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface DeckBoardProps {
  /** All cards called so far, in order (turn = 0-based index) */
  entries: CardHistoryEntry[];
  /** Card number currently being called — shows pulsing ring */
  currentNumber?: number;
  /** Cards catalog passed through from allCards (reserved for name resolution) */
  allCards?: any[];
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function DeckBoard({ entries, currentNumber, allCards: _allCards = [] }: DeckBoardProps) {
  // Build quick lookup: card number (1-54) → entry
  const calledMap = useMemo(() => {
    const m = new Map<number, CardHistoryEntry>();
    for (const e of entries) {
      if (e.number > 0) m.set(e.number, e);
    }
    return m;
  }, [entries]);

  return (
    <div className="p-3 select-none">
      {/* 6 cols on mobile, 9 cols on sm+ (6 rows × 9 cols = 54 cards) */}
      <div className="grid grid-cols-6 sm:grid-cols-9 gap-1">
        {Array.from({ length: 54 }, (_, i) => {
          const num = i + 1;
          const entry = calledMap.get(num);
          const isCurrent = num === currentNumber;
          const isCalled = !!entry;
          const emoji = LOTERIA_EMOJI[num] ?? "🃏";
          const imgSrc = CARD_IMAGE[num];

          return (
            <div
              key={num}
              className={[
                "relative overflow-hidden rounded border transition-all duration-300",
                isCurrent
                  ? "border-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.7)] ring-1 ring-amber-400/70 animate-pulse"
                  : isCalled
                    ? "border-indigo-500/60 shadow-[0_0_4px_rgba(99,102,241,0.3)]"
                    : "border-slate-800/50",
              ].join(" ")}
              style={{ aspectRatio: "2/3" }}
              title={
                entry
                  ? `#${num} ${entry.name} — Turno ${entry.turn + 1}`
                  : `#${num} ${emoji}`
              }
            >
              {imgSrc ? (
                <Image
                  src={imgSrc}
                  alt={`Carta ${num}`}
                  fill
                  sizes="42px"
                  className={`object-cover transition-all duration-500 ${
                    isCalled ? "opacity-100" : "opacity-25 grayscale"
                  }`}
                  draggable={false}
                />
              ) : (
                <div
                  className={`absolute inset-0 flex items-center justify-center text-[10px] transition-all duration-500 ${
                    isCalled ? "opacity-100" : "opacity-20 grayscale"
                  }`}
                  style={{
                    background: isCalled
                      ? `radial-gradient(circle at 50% 0%, hsl(${(num * 47) % 360},50%,28%) 0%, hsl(${(num * 47) % 360},40%,12%) 100%)`
                      : "hsl(220,15%,10%)",
                  }}
                >
                  {emoji}
                </div>
              )}

              {/* Turn number badge */}
              {isCalled && (
                <div className="absolute bottom-0 left-0 right-0 bg-black/75 z-10">
                  <span className="text-[5px] font-black text-white block text-center leading-tight py-px">
                    {entry!.turn + 1}
                  </span>
                </div>
              )}

              {/* Active card ring overlay */}
              {isCurrent && (
                <div className="absolute inset-0 border-2 border-amber-400/90 rounded pointer-events-none z-20" />
              )}

              {/* Tiny card number for uncalled cards */}
              {!isCalled && !isCurrent && (
                <div className="absolute top-px left-px z-10">
                  <span className="text-[4px] font-black text-slate-700 leading-none">{num}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex items-center justify-center gap-3 mt-3 text-[8px] text-slate-500 font-bold">
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-3.5 rounded-sm border border-indigo-500/60 bg-indigo-950/50 inline-block" />
          Cantada
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-3.5 rounded-sm border border-slate-800/50 bg-slate-900/30 inline-block opacity-50" />
          Pendiente
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-3.5 rounded-sm border border-amber-400/80 bg-amber-950/40 inline-block animate-pulse" />
          Actual
        </span>
        <span className="text-slate-600 font-bold">
          {entries.length}/54
        </span>
      </div>
    </div>
  );
}
