"use client";
import React, { useCallback, useState } from "react";
import HoldButton from "@/components/ui/HoldButton";
import { useSession } from "@/context/SessionContext";

export interface OddsRow { label: string; pct: number }

export interface ConfirmCardProps {
  title: string;
  lines?: string[];
  price: { amount: number; currency: "axoficha" | "frijolito" };
  odds?: OddsRow[];
  holdMs?: number;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
}

const CURRENCY_LABELS: Record<"axoficha" | "frijolito", { icon: string; label: string; variant: "primary" | "amber" }> = {
  axoficha:  { icon: "💎", label: "AXF",  variant: "primary" },
  frijolito: { icon: "🪙", label: "FRJ",  variant: "amber"   },
};

/**
 * Tarjeta de confirmación de compra con tabla de odds y HoldButton.
 * REGLA: toda compra pasa por ConfirmCard (odds + hold).
 */
export function ConfirmCard({
  title,
  lines = [],
  price,
  odds,
  holdMs = 1000,
  onConfirm,
  onCancel,
}: ConfirmCardProps) {
  const { balances } = useSession();
  const cur = CURRENCY_LABELS[price.currency];

  const balance: number =
    price.currency === "axoficha"
      ? (balances?.axf ?? balances?.axoficha_balance ?? 0)
      : (balances?.gal ?? balances?.frj ?? balances?.frijolito_balance ?? 0);

  const insufficient = balance < price.amount;
  const remaining = Math.max(0, balance - price.amount);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await onConfirm();
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { detail?: string } }; message?: string })
        ?.response?.data?.detail ?? (e as { message?: string })?.message ?? "Error";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [onConfirm]);

  return (
    <div
      className="rounded-xl border border-white/20 bg-[#1a102f]/95 backdrop-blur-sm p-4 shadow-2xl"
      style={{ minWidth: 240, maxWidth: 320 }}
      role="dialog"
      aria-modal
      aria-label={`Confirmar: ${title}`}
    >
      {/* Título */}
      <p className="text-sm font-bold text-white text-center mb-2">{title}</p>

      {/* Líneas informativas */}
      {lines.map((l, i) => (
        <p key={i} className="text-xs text-white/70 text-center leading-tight">{l}</p>
      ))}

      {/* Precio */}
      <div className="flex items-center justify-center gap-1 mt-3 mb-1">
        <span className="text-base">{cur.icon}</span>
        <span className="text-base font-bold text-white">{price.amount.toLocaleString()}</span>
        <span className="text-xs text-white/50">{cur.label}</span>
      </div>
      <p className="text-xs text-white/50 text-center mb-3">
        {insufficient ? "Saldo insuficiente" : `Te quedan ${remaining.toLocaleString()} ${cur.label}`}
      </p>

      {/* Tabla de odds */}
      {odds && odds.length > 0 && (
        <div className="mb-3 rounded-lg border border-white/10 overflow-hidden">
          <p className="text-[10px] text-white/40 text-center py-1 border-b border-white/10 uppercase tracking-wide">
            Probabilidades
          </p>
          {odds.map((row, i) => (
            <div key={i} className="flex justify-between px-3 py-1 text-[11px] text-white/80 border-b last:border-0 border-white/10">
              <span>{row.label}</span>
              <span className="font-medium">{row.pct.toFixed(1)}%</span>
            </div>
          ))}
        </div>
      )}

      {/* Error */}
      {error && (
        <p className="text-xs text-red-400 text-center mb-2">{error}</p>
      )}

      {/* Botones */}
      <HoldButton
        onConfirm={handleConfirm}
        label={loading ? "Procesando…" : "Mantener para confirmar"}
        duration={holdMs}
        variant={cur.variant}
        disabled={insufficient || loading}
      />
      <button
        onClick={onCancel}
        className="mt-2 w-full text-xs text-white/50 py-3 rounded-lg active:bg-white/5 min-h-[44px]"
        aria-label="Cancelar compra"
      >
        Cancelar
      </button>
    </div>
  );
}
