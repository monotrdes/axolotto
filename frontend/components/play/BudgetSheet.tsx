"use client";

/**
 * F4 — Sheet de presupuesto.
 * (BudgetScreen inlineado; el archivo screens/BudgetScreen.tsx fue borrado en F4 cierre)
 */

import React, { useState } from "react";
import { X, Coins } from "lucide-react";
import { useWorld } from "@/state/WorldStateContext";
import { useSession } from "@/context/SessionContext";

export default function BudgetSheet() {
  const { state, dispatch } = useWorld();
  const { balances } = useSession();
  const sheet = state.sheet;

  const [budget, setBudget] = useState(100);
  const [lossLimitPct, setLossLimitPct] = useState(30);
  const [profitLimitPct, setProfitLimitPct] = useState(50);
  const [error, setError] = useState<string | null>(null);

  if (sheet?.kind !== "budget") return null;

  const { onSubmit } = sheet;

  const saldo = Math.floor(balances?.frijolitos ?? 0);
  const maxBudget = Math.max(100, saldo);
  const lossValue = Math.round((budget * lossLimitPct) / 100);
  const profitValue = Math.round((budget * profitLimitPct) / 100);
  const overBudget = budget > saldo;
  const ratio = saldo > 0 ? budget / saldo : 0;
  const budgetTrackColor = ratio < 0.5 ? "accent-emerald-500" : ratio < 0.8 ? "accent-yellow-500" : "accent-red-500";

  const handleContinue = () => {
    if (overBudget) { setError("Presupuesto supera tu saldo"); return; }
    dispatch({ type: "CLOSE_SHEET" });
    onSubmit({ budgetGal: budget, lossLimitPct, profitLimitPct });
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-[var(--z-sheet)] animate-slide-up">
      <div className="bg-[#0f0f23] border-t border-white/10 rounded-t-2xl shadow-2xl max-w-lg mx-auto max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-[#0f0f23] flex items-center justify-between px-5 pt-4 pb-3 border-b border-white/5 z-10">
          <p className="font-black text-white text-sm uppercase tracking-wider">Presupuesto</p>
          <button
            onClick={() => dispatch({ type: "CLOSE_SHEET" })}
            aria-label="Cerrar presupuesto"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest">Presupuesto</h3>
            <div className="flex items-center gap-1.5 text-[10px] font-black text-amber-400">
              <Coins size={11} /> Tu saldo: {saldo.toLocaleString()} FRJ
            </div>
          </div>

          {error && (
            <div className="bg-red-950/50 border border-red-500/30 text-red-300 text-[10px] font-bold rounded-xl p-2.5">
              {error}
            </div>
          )}

          {/* Budget */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-[10px] font-black">
              <span className="text-slate-400 uppercase tracking-wider">Presupuesto para Escrow</span>
              <span className={overBudget ? "text-red-400" : "text-amber-400"}>{budget} FRJ</span>
            </div>
            <div className="bg-slate-950/80 rounded-2xl border border-slate-800/80 p-3.5 flex items-center gap-4">
              <input type="range" min="10" max={maxBudget} step="5" value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className={`flex-1 ${budgetTrackColor} cursor-pointer h-1.5 bg-slate-800 rounded-lg appearance-none`} />
              <input type="number" min="10" max={maxBudget} step="5" value={budget}
                onChange={(e) => setBudget(Math.min(maxBudget, Math.max(10, Number(e.target.value))))}
                className="w-20 bg-slate-900 border border-slate-700 text-amber-400 font-black text-sm text-right px-2 py-1 rounded-xl appearance-none" />
            </div>
            {overBudget && <p className="text-[10px] text-red-400 font-bold">Presupuesto supera tu saldo disponible</p>}
          </div>

          {/* Loss limit */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-[10px] font-black">
              <span className="text-slate-400 uppercase tracking-wider">Detener en Perdida de</span>
              <span className="text-rose-400">{lossLimitPct}% aprox. {lossValue} FRJ</span>
            </div>
            <div className="bg-slate-950/80 rounded-2xl border border-slate-800/80 p-3.5 flex items-center gap-4">
              <input type="range" min="5" max="80" step="5" value={lossLimitPct}
                onChange={(e) => setLossLimitPct(Number(e.target.value))}
                className="flex-1 accent-rose-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg appearance-none" />
              <span className="w-16 text-right font-mono font-black text-rose-400 text-sm shrink-0">{lossLimitPct}%</span>
            </div>
          </div>

          {/* Profit limit */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-[10px] font-black">
              <span className="text-slate-400 uppercase tracking-wider">Detener en Ganancia de</span>
              <span className="text-emerald-400">{profitLimitPct}% aprox. +{profitValue} FRJ</span>
            </div>
            <div className="bg-slate-950/80 rounded-2xl border border-slate-800/80 p-3.5 flex items-center gap-4">
              <input type="range" min="10" max="300" step="10" value={profitLimitPct}
                onChange={(e) => setProfitLimitPct(Number(e.target.value))}
                className="flex-1 accent-emerald-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg appearance-none" />
              <span className="w-16 text-right font-mono font-black text-emerald-400 text-sm shrink-0">{profitLimitPct}%</span>
            </div>
          </div>

          {/* Summary */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-1.5">
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Resumen</p>
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Presupuesto:</span>
              <span className="font-black text-white">{budget} FRJ</span>
            </div>
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Si pierde el {lossLimitPct}%:</span>
              <span className="font-black text-rose-400">sale con mas de {budget - lossValue} FRJ</span>
            </div>
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Si gana el {profitLimitPct}%:</span>
              <span className="font-black text-emerald-400">sale con mas de {budget + profitValue} FRJ</span>
            </div>
          </div>

          <button onClick={handleContinue} disabled={overBudget}
            className="w-full py-4 bg-gradient-to-r from-[var(--brand-hot)] to-indigo-600 hover:from-pink-500 hover:to-indigo-500 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 text-white font-black text-sm uppercase tracking-widest rounded-2xl transition-all shadow-[0_0_20px_var(--brand-glow)] active:scale-[0.98] disabled:cursor-not-allowed disabled:shadow-none">
            Continuar
          </button>
        </div>
      </div>
    </div>
  );
}
