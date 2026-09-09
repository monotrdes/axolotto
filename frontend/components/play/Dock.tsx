"use client";
import type { AreaId } from "@/state/worldState";

interface DockProps {
  area: AreaId;
  inGame: boolean;
  highlightPlay: boolean;
  dailyClaimAvailable: boolean;
  onArea: (area: AreaId) => void;
  onPlay: () => void;
}

const AREAS: { id: AreaId; emoji: string; label: string; color: string }[] = [
  { id: "santuario", emoji: "🪺", label: "Santuario", color: "#E4007C" },
  { id: "piramide", emoji: "🗿", label: "Pirámide", color: "#F59E0B" },
  { id: "tianguis", emoji: "🏪", label: "Tianguis", color: "#FF6B35" },
];

/** Dock mínimo: 3 áreas + JUGAR. Nada más flota sobre el pulgar. */
export default function Dock({ area, inGame, highlightPlay, dailyClaimAvailable, onArea, onPlay }: DockProps) {
  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-[var(--z-hud)] bg-[#060610]/90 backdrop-blur-xl border-t border-white/5 pb-[env(safe-area-inset-bottom)]"
      aria-label="Navegación del mundo"
    >
      <div className="flex items-center justify-around px-2 pt-1.5 pb-2 max-w-xl mx-auto gap-1">
        {AREAS.map((a) => {
          const active = a.id === area;
          return (
            <button
              key={a.id}
              onClick={() => onArea(a.id)}
              aria-current={active ? "location" : undefined}
              className={`relative flex flex-col items-center justify-center min-w-[56px] min-h-[52px] rounded-xl transition-all ${
                inGame ? "opacity-40" : "active:scale-95"
              }`}
            >
              <span
                className="text-2xl leading-none transition-transform"
                style={{
                  transform: active ? "scale(1.15) translateY(-1px)" : "scale(1)",
                  filter: active ? `drop-shadow(0 0 6px ${a.color})` : "none",
                }}
              >
                {a.emoji}
              </span>
              <span className="text-[9px] font-bold mt-1 leading-none" style={{ color: active ? a.color : "#6B7280" }}>
                {a.label}
              </span>
              {a.id === "santuario" && dailyClaimAvailable && (
                <span className="absolute top-1 right-2 w-2 h-2 rounded-full bg-red-500 shadow-[0_0_6px_2px_rgba(239,68,68,0.7)] animate-pulse" />
              )}
            </button>
          );
        })}
        <button
          onClick={onPlay}
          className={`relative min-w-[96px] min-h-[52px] px-4 rounded-2xl font-black text-sm tracking-wider text-black transition-all active:scale-95 ${
            highlightPlay ? "animate-pulse ring-4 ring-amber-300/60" : ""
          }`}
          style={{
            background: "linear-gradient(135deg, #FBD38D, #F59E0B, #C2410C)",
            boxShadow: "0 0 20px 2px rgba(245,158,11,0.45)",
          }}
        >
          {inGame ? "🎴 EN PARTIDA" : "🎰 JUGAR"}
        </button>
      </div>
    </nav>
  );
}
