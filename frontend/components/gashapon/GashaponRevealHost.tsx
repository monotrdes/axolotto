"use client";
/**
 * GashaponRevealHost — host DOM para la secuencia de revelado de cápsulas.
 * Equivalente a UnboxingModal pero para el flujo del Gashapon diegético.
 * F6b: el Gashapon.tsx legacy es eliminado; este componente es la nueva entrada.
 */
import React, { useState, useCallback } from "react";
import type { Tier } from "./tierConfig";
import type { GashaRarity } from "./rarityConfig";
import { mapResultToRarity } from "./rarityConfig";
import LegendaryOverlay from "./LegendaryOverlay";
import RevealSequence from "./RevealSequence";
import type { GashaponRollResult } from "@/components/play/hotspotRouter";

export interface GashaponRevealState {
  results: GashaponRollResult[];
  tier: Tier;
  index: number; // which result is being revealed
}

interface GashaponRevealHostProps {
  reveal: GashaponRevealState | null;
  onClose: () => void;
}

export default function GashaponRevealHost({ reveal, onClose }: GashaponRevealHostProps) {
  if (!reveal) return null;

  const { results, tier, index } = reveal;
  const current = results[index];
  if (!current) return null;

  const rarity: GashaRarity = current.is_legendary ? "legendary" : mapResultToRarity(current.rarity);

  return (
    <div
      className="fixed inset-0 z-[var(--z-sheet)] flex flex-col items-center justify-center bg-black/80 backdrop-blur-sm animate-tab-fade"
      aria-modal="true"
      aria-label="Revelado de cápsula"
    >
      {/* Overlay legendaria sobre la secuencia */}
      {current.is_legendary && (
        <LegendaryOverlay legendaryType={current.legendary_type ?? undefined} />
      )}

      <div className="relative w-full max-w-sm px-4">
        <RevealSequence
          result={current}
          tier={tier}
          rarity={rarity}
          onClose={onClose}
          closeLabel={index < results.length - 1 ? "Siguiente" : "Cerrar"}
        />
      </div>
    </div>
  );
}

/**
 * Hook para manejar el estado del revelado del Gashapon desde page.tsx / GameCanvasWithCards.
 */
export function useGashaponReveal() {
  const [reveal, setReveal] = useState<GashaponRevealState | null>(null);

  const start = useCallback((results: GashaponRollResult[], tier: Tier) => {
    setReveal({ results, tier, index: 0 });
  }, []);

  const close = useCallback(() => setReveal(null), []);

  return { reveal, start, close };
}
