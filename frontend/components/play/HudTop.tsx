"use client";
import type { CSSProperties } from "react";
import { Settings } from "lucide-react";
import VipChip from "@/components/play/VipChip";
import HubStatusDot from "@/components/ui/HubStatusDot";

export interface Floater { id: string; amount: string; x: number }

interface HudTopProps {
  axofichas: number;
  frijolitos: number;
  floatingAxg: Floater[];
  floatingGal: Floater[];
  onFloaterEnd: (kind: "axg" | "gal", id: string) => void;
  onBuyAxf: () => void;
  vip: { enabled: boolean; tier?: string; daysRemaining?: number; pendingGal?: number; onOpen: () => void };
  onSettings: () => void;
}

/** Barra superior mínima: saldos (AXF abre Mercado Pago), VIP y ajustes (hasta F6). */
export default function HudTop({
  axofichas, frijolitos, floatingAxg, floatingGal, onFloaterEnd, onBuyAxf, vip, onSettings,
}: HudTopProps) {
  return (
    <header className="fixed top-0 left-0 right-0 z-[var(--z-hud)] min-h-14 flex items-center justify-between px-3 sm:px-6 bg-[#060610]/80 backdrop-blur-xl border-b border-white/5 pt-[env(safe-area-inset-top)] pointer-events-none">
      <div className="hidden sm:flex items-center gap-2 select-none">
        <span className="text-xl">🦎</span>
        <span className="font-extrabold text-lg text-[#FF8DA1] tracking-tight">AXOLOTTO</span>
      </div>
      <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
        <button
          onClick={onBuyAxf}
          title="Comprar Axofichas"
          aria-label="Comprar Axofichas"
          className="relative flex items-center gap-1.5 bg-[#1C1C35]/80 px-3 min-h-[44px] rounded-full border border-[#E4007C]/20 hover:border-[#E4007C]/50 transition-all active:scale-95"
        >
          <span className="text-sm select-none">💎</span>
          <span className="text-[#E4007C] font-bold text-sm tabular-nums">{Math.floor(axofichas)}</span>
          <span className="text-gray-500 text-[10px] font-bold">+</span>
          {floatingAxg.map((f) => (
            <span
              key={f.id}
              style={{ "--x": `${f.x}px` } as CSSProperties}
              className="absolute pointer-events-none text-xs font-black text-[#E4007C] animate-float-up whitespace-nowrap"
              onAnimationEnd={() => onFloaterEnd("axg", f.id)}
            >
              {f.amount}
            </span>
          ))}
        </button>
        <div className="relative flex items-center gap-1.5 bg-[#1C1C35]/80 px-3 min-h-[44px] rounded-full border border-amber-500/20" title="Frijolitos">
          <span className="text-sm select-none">🪙</span>
          <span className="text-amber-500 font-bold text-sm tabular-nums">{frijolitos.toFixed(0)}</span>
          {floatingGal.map((f) => (
            <span
              key={f.id}
              style={{ "--x": `${f.x}px` } as CSSProperties}
              className="absolute pointer-events-none text-xs font-black text-amber-500 animate-float-up whitespace-nowrap"
              onAnimationEnd={() => onFloaterEnd("gal", f.id)}
            >
              {f.amount}
            </span>
          ))}
        </div>
        {vip.enabled && (
          <VipChip vipTier={vip.tier} daysRemaining={vip.daysRemaining} pendingGal={vip.pendingGal} onClick={vip.onOpen} />
        )}
        <button
          onClick={onSettings}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-[#1C1C35]/80 border border-white/5 text-gray-500 hover:text-[#FF8DA1] transition-all"
          title="Ajustes"
          aria-label="Ajustes"
        >
          <Settings size={14} />
        </button>
        <HubStatusDot className="ml-1" />
      </div>
    </header>
  );
}
