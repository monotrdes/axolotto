"use client";
import { useState } from "react";

interface Props {
  axoName: string;
  karma: "lucky" | "salty";
  onOpenLegacyCatalog: () => void;
  onPlayFree: () => void;
}

const AXO_DIALOGUE_BY_KARMA = {
  lucky: "¡Tutorial completo! Quiero seguir practicando y conocer cada rincón del simulador.",
  salty: "El tutorial estuvo intenso. Sigamos practicando hasta dominar cada patrón.",
};

export default function PostTutorialBranch({ axoName, karma, onOpenLegacyCatalog, onPlayFree }: Props) {
  const [chosen, setChosen] = useState<"simulation" | "free" | null>(null);

  const handleSimulation = () => {
    setChosen("simulation");
    setTimeout(onOpenLegacyCatalog, 600);
  };
  const handleFree = () => {
    setChosen("free");
    setTimeout(onPlayFree, 600);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center px-6"
      style={{ background: "radial-gradient(ellipse at center, #0a0f1a 0%, #020408 100%)" }}
    >
      {/* Axolotito */}
      <div className="text-8xl mb-2 animate-webito-float">🦎</div>
      <p
        className="text-sm font-black tracking-widest mb-1"
        style={{ color: karma === "lucky" ? "#FBBF24" : "#60A5FA" }}
      >
        {axoName.toUpperCase()}
      </p>
      <p className="mb-5 text-[10px] font-bold uppercase tracking-[0.22em] text-amber-400/80">
        Simulador local de desarrollo
      </p>

      {/* Diálogo del Axo */}
      <div className="max-w-sm w-full bg-black/60 border border-cyan-500/30 rounded-2xl p-5 mb-8 text-center">
        <p className="text-sm text-cyan-100 italic leading-relaxed">
          {AXO_DIALOGUE_BY_KARMA[karma]}
        </p>
      </div>

      {/* Las dos opciones */}
      <div className="max-w-sm w-full space-y-4">
        {/* Herramientas económicas históricas, sólo en simulación local. */}
        <button
          onClick={handleSimulation}
          disabled={chosen !== null}
          className="w-full py-5 rounded-2xl font-black text-lg transition-all transform hover:scale-105 active:scale-95 disabled:opacity-60 text-white"
          style={{
            background: chosen === "simulation"
              ? "linear-gradient(135deg, #FBBF24, #F59E0B)"
              : "linear-gradient(135deg, #E4007C, #B30062)",
            boxShadow: "0 0 30px rgba(228,0,124,0.4)",
          }}
        >
          🧪 Explorar simulador local
          <span className="block text-xs font-normal opacity-80 mt-0.5">
            Herramientas históricas · sólo desarrollo
          </span>
        </button>

        {/* Opción gratuita */}
        <button
          onClick={handleFree}
          disabled={chosen !== null}
          className="w-full py-4 rounded-2xl font-black text-base border border-white/10 hover:border-white/30 transition-all transform hover:scale-102 active:scale-98 disabled:opacity-60 text-white"
          style={{ background: "rgba(255,255,255,0.04)" }}
        >
          🎴 Seguir jugando gratis
          <span className="block text-xs font-normal text-gray-400 mt-0.5">
            Partidas de práctica · sin cuota ni premio retirable
          </span>
        </button>
      </div>

      <p className="text-gray-600 text-xs mt-6 text-center max-w-xs">
        Esta pantalla existe únicamente para probar el modo legacy en una red local.
      </p>
    </div>
  );
}
