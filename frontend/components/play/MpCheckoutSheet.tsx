"use client";
import { useEffect, useState } from "react";
import BottomSheet from "@/components/ui/BottomSheet";
import { API_BASE } from "@/lib/api";
import { useSession } from "@/context/SessionContext";
import { useToast } from "@/context/ToastContext";

interface MpPack { pack_axf: number; mxn: number; label: string }

/** Único punto de compra de AXF con dinero real (Mercado Pago Checkout Pro). */
export default function MpCheckoutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { token, balances } = useSession();
  const { toast } = useToast();
  const [packs, setPacks] = useState<MpPack[] | null>(null);
  const [loading, setLoading] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    fetch(`${API_BASE}/payments/mercadopago/packs`)
      .then((r) => r.json())
      .then((d) => setPacks(d.packs ?? []))
      .catch(() => setPacks([]));
  }, [open]);

  const pay = async (pack_axf: number) => {
    if (loading !== null) return;
    setLoading(pack_axf);
    try {
      const res = await fetch(`${API_BASE}/payments/checkout/mercadopago`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ pack_axf }),
      });
      if (res.status === 503) { toast.error("Pagos no disponibles todavía"); setLoading(null); return; }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error((err as { detail?: string }).detail || "Error al iniciar el pago");
        setLoading(null);
        return;
      }
      const data = await res.json();
      try { localStorage.setItem(`mp_order_${data.order_ref}`, JSON.stringify({ pack_axf })); } catch {}
      window.location.assign(data.checkout_url); // el botón queda cargando: la página redirige
    } catch {
      toast.error("Error de conexión");
      setLoading(null);
    }
  };

  const best = packs?.length ? Math.max(...packs.map((p) => p.pack_axf)) : null;

  return (
    <BottomSheet open={open} onClose={onClose} title="El Banco · Comprar Axofichas" accent="#009EE3">
      <div className="px-5 pb-6">
        <p className="text-xs text-slate-400 mb-1">
          Tienes <span className="text-[#E4007C] font-black">💎 {Math.floor(Number(balances?.axofichas || 0))} AXF</span>
        </p>
        <p className="text-[10px] text-slate-500 mb-4 leading-relaxed">
          Las Axofichas son moneda del juego: no son retirables ni convertibles a dinero.
        </p>
        {packs === null ? (
          <p className="text-center text-slate-500 animate-pulse py-6 text-sm">Cargando packs…</p>
        ) : packs.length === 0 ? (
          <p className="text-center text-slate-500 py-6 text-sm">Pagos no disponibles todavía.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {packs.map((p) => (
              <div
                key={p.pack_axf}
                className={`relative flex flex-col gap-2 rounded-2xl p-3 border ${
                  p.pack_axf === best ? "bg-yellow-950/20 border-yellow-500/40" : "bg-slate-900/60 border-slate-800/70"
                }`}
              >
                {p.pack_axf === best && (
                  <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-yellow-500 text-slate-950 font-black text-[7px] px-2 py-0.5 rounded-full uppercase tracking-wider whitespace-nowrap">
                    Mejor valor
                  </span>
                )}
                <div className="text-center pt-1">
                  <div className="text-yellow-400 font-black text-xl leading-none">💎 {p.pack_axf}</div>
                  <div className="text-[9px] text-slate-500 font-semibold">AXF</div>
                  <div className="text-white font-bold text-sm mt-1">${p.mxn} MXN</div>
                </div>
                <button
                  onClick={() => void pay(p.pack_axf)}
                  disabled={loading !== null}
                  aria-label={`Comprar ${p.pack_axf} AXF por $${p.mxn} MXN con Mercado Pago`}
                  className="w-full min-h-[44px] bg-gradient-to-r from-[#009EE3] to-[#00C8E0] text-white font-black text-[10px] uppercase tracking-wide rounded-xl transition-all active:scale-[0.97] disabled:opacity-60 flex items-center justify-center"
                >
                  {loading === p.pack_axf ? (
                    <span className="inline-block w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : "💳 Pagar"}
                </button>
              </div>
            ))}
          </div>
        )}
        <p className="text-[9px] text-slate-600 text-center mt-3">Tarjeta · SPEI · OXXO · Transferencia — vía Mercado Pago</p>
      </div>
    </BottomSheet>
  );
}
