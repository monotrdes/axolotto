"use client";
import React, { useState } from 'react';

const ENABLE_CRYPTO = process.env.NEXT_PUBLIC_ENABLE_CRYPTO === 'true';
import { X, ChevronRight } from 'lucide-react';
import HoldButton from '@/components/ui/HoldButton';
import BottomSheet from '@/components/ui/BottomSheet';
import CryptoCheckout from '@/components/CryptoCheckout';
import { useProductPolicy } from '@/hooks/useProductPolicy';
import { useAccountCapabilities } from '@/context/AccountCapabilitiesContext';
import { canSpendStoreCurrency } from '@/lib/accountCapabilities';
import type { StoreItem } from '@/types/store';
import { useToast } from '@/context/ToastContext';
import { API_BASE } from '@/lib/api';

const MP_PACKS: Array<{ axf: number; mxn: number; best?: boolean }> = [
  { axf: 50,   mxn: 100  },
  { axf: 150,  mxn: 300  },
  { axf: 400,  mxn: 800  },
  { axf: 1000, mxn: 2000, best: true },
];

interface CaveLevelPath {
  type: string;
  cost_axg?: number;
  cost_frj?: number;
}

interface CaveLevel {
  name: string;
  spots: number;
  paths?: CaveLevelPath[];
}

interface OfficialTabProps {
  items: StoreItem[];
  userId: string;
  token: string | null;
  recargarSaldos: () => void;
  cambiarTab: (tab: string) => void;
  setStoreTab: (tab: 'official' | 'market' | 'reciclon') => void;
  setSobresDrawerAbierto: (v: boolean) => void;
  sobresDrawerAbierto: boolean;
  setWebitosDrawerAbierto: (v: boolean) => void;
  webitosDrawerAbierto: boolean;
  setCryptoCheckoutOpen: (v: boolean) => void;
  cryptoCheckoutOpen: boolean;

  /** Called when a booster/egg is bought */
  comprarItem: (itemId: number, moneda: string) => Promise<void>;

  maxNidos?: number;
  totalEggsInInventory?: number;
  totalAxolotitosHatched?: number;
  nextCaveLevel?: CaveLevel;
}

export default function OfficialTab({
  items,
  userId,
  token,
  recargarSaldos,
  cambiarTab,
  setStoreTab,
  setSobresDrawerAbierto,
  sobresDrawerAbierto,
  setWebitosDrawerAbierto,
  webitosDrawerAbierto,
  setCryptoCheckoutOpen,
  cryptoCheckoutOpen,
  comprarItem,
  maxNidos,
  totalEggsInInventory,
  totalAxolotitosHatched,
  nextCaveLevel,
}: OfficialTabProps) {
  const { capabilities, loading: productPolicyLoading } = useProductPolicy();
  const { capabilities: accountCapabilities } = useAccountCapabilities();
  const fixedItemShopEnabled = capabilities.commerce.fixed_item_shop;
  const cryptoCheckoutEnabled = capabilities.commerce.crypto_checkout;
  const randomizedPurchasesEnabled = capabilities.commerce.purchased_random_rewards;
  const canBrowseRandomCatalog = fixedItemShopEnabled && randomizedPurchasesEnabled;
  const canSpendFrj = fixedItemShopEnabled;
  const canSpendAxf = fixedItemShopEnabled && accountCapabilities.can_purchase;
  const canBuyRandomWithFrj = canBrowseRandomCatalog && canSpendFrj;
  const canBuyRandomWithAxf = canBrowseRandomCatalog && canSpendAxf;
  const playerMarketplaceEnabled = capabilities.commerce.player_marketplace;
  const reciclonEnabled = capabilities.assets.reciclon;

  // Bazar del Cenote: decoraciones de cueva comprables con FRJ
  const [decorDrawerAbierto, setDecorDrawerAbierto] = useState(false);
  const decoraciones = items.filter((i) => i.item_type?.toUpperCase() === 'CAVE_ITEM');

  // Mercado Pago checkout
  const { toast } = useToast();
  const [mpLoading, setMpLoading] = useState<number | null>(null);

  const handleMpCheckout = async (pack_axf: number) => {
    if (!token) { toast.error('Inicia sesion para comprar'); return; }
    if (mpLoading !== null) return;
    setMpLoading(pack_axf);
    try {
      const res = await fetch(`${API_BASE}/payments/checkout/mercadopago`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ pack_axf }),
      });
      if (res.status === 503) {
        toast.error('Pagos no disponibles todavia');
        setMpLoading(null);
        return;
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error((err as any).detail || 'Error al iniciar el pago');
        setMpLoading(null);
        return;
      }
      const data = await res.json();
      try { localStorage.setItem(`mp_order_${data.order_ref}`, JSON.stringify({ pack_axf })); } catch {}
      window.location.href = data.checkout_url;
      // Button stays in loading state — page will redirect
    } catch {
      toast.error('Error de conexion');
      setMpLoading(null);
    }
  };

  const ocupadosTotal = (totalEggsInInventory ?? 0) + (totalAxolotitosHatched ?? 0);
  const sinNidosGlobal =
    maxNidos !== undefined &&
    totalEggsInInventory !== undefined &&
    totalAxolotitosHatched !== undefined &&
    ocupadosTotal >= maxNidos;
  // Primer path disponible de expansión del cenote (cualquier tipo)
  const firstCavePath = nextCaveLevel?.paths?.[0] ?? null;

  const requestPurchase = (
    itemId: number,
    currency: string,
    requiresRandomReward = false,
  ): boolean => {
    if (!fixedItemShopEnabled) {
      toast.error('Esta sección está desactivada temporalmente');
      return false;
    }
    if (!canSpendStoreCurrency(currency, accountCapabilities)) {
      toast.error('Tu cuenta no tiene permiso para usar esa moneda en este momento');
      return false;
    }
    if (requiresRandomReward && !randomizedPurchasesEnabled) {
      toast.error('Las recompensas aleatorias no están habilitadas ahora');
      return false;
    }

    void comprarItem(itemId, currency);
    return true;
  };

  /** Elimina sufijos de jerga interna del nombre visible; señala si lleva "1ra Edición". */
  const sanitizeName = (raw: string): { clean: string; is1raEdicion: boolean } => {
    const is1raEdicion = /\(1ra Edición\)/i.test(raw);
    const clean = raw.replace(/\s*\((Fase \d+|1ra Edición)\)/gi, '').trim();
    return { clean, is1raEdicion };
  };

  return (
    <div className="max-w-xl mx-auto flex flex-col">
      {/* === PAPEL PICADO === */}
      <div className="flex justify-between w-full gap-1 mb-6 overflow-hidden select-none h-6">
        {['#0ea5e9', '#10b981', '#f97316', '#ec4899', '#ef4444', '#3b82f6', '#f59e0b', '#14b8a6'].map(
          (color, i) => (
            <div
              key={i}
              className="flex-1 h-5 flex items-center justify-center text-[8px] font-black text-black/60 relative"
              style={{
                backgroundColor: color,
                clipPath: 'polygon(0% 0%, 100% 0%, 100% 85%, 50% 100%, 0% 85%)',
              }}
            >
              ☺
            </div>
          ),
        )}
      </div>

      {/* === CARD GOLDEN: EL BANCO === */}
      <div className="bg-gradient-to-br from-slate-950 via-[#272710]/20 to-slate-950 border border-yellow-500/40 rounded-[2rem] p-6 mb-6 shadow-[0_0_30px_rgba(234,179,8,0.08)] relative overflow-hidden group">
        <div className="absolute top-0 right-0 text-[120px] opacity-5 select-none pointer-events-none leading-none">
          💎
        </div>

        <div className="flex items-start gap-4 mb-5">
          <div className="w-14 h-14 bg-gradient-to-br from-yellow-400 to-amber-600 rounded-2xl flex items-center justify-center text-3xl shadow-lg shadow-yellow-500/20 group-hover:scale-105 transition-transform duration-300">
            💎
          </div>
          <div>
            <h3 className="text-xl font-black text-yellow-400 tracking-tight uppercase">
              Créditos internos
            </h3>
            <p className="text-xs text-slate-400">Para personalización y progresión dentro del juego</p>
          </div>
        </div>

        {/* Recargar con cripto — requiere flag de build Y política de producto */}
        {ENABLE_CRYPTO && (cryptoCheckoutEnabled ? (
          <button
            onClick={() => setCryptoCheckoutOpen(true)}
            className="w-full flex items-center justify-between bg-gradient-to-r from-purple-950/40 via-[#1a0a2e]/60 to-purple-950/40 hover:via-purple-950/50 border border-purple-500/25 hover:border-purple-500/50 rounded-2xl p-3.5 transition-all duration-300 group active:scale-[0.98]"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-purple-500 to-pink-600 rounded-xl flex items-center justify-center text-xl shadow-md shadow-purple-500/20 group-hover:scale-105 transition-transform shrink-0">
                💎
              </div>
              <div className="text-left">
                <div className="text-[11px] font-black text-white uppercase tracking-wide">
                  Recargar créditos internos con USDC
                </div>
                <div className="text-[9px] text-slate-500">
                  Solo para uso dentro de Axolotto · sin retiro
                </div>
              </div>
            </div>
            <div className="w-7 h-7 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 group-hover:bg-purple-500 group-hover:text-white transition-all shrink-0">
              <ChevronRight size={14} />
            </div>
          </button>
        ) : (
          <div
            role="status"
            className="w-full rounded-2xl border border-slate-700/60 bg-slate-900/50 p-3.5 text-center"
          >
            <p className="text-[11px] font-black uppercase tracking-wide text-slate-300">
              {productPolicyLoading ? 'Verificando disponibilidad segura' : 'Recargas desactivadas'}
            </p>
            <p className="mt-1 text-[9px] text-slate-500">
              Puedes explorar y progresar sin comprar créditos.
            </p>
          </div>
        ))}

        <div className="mt-3 rounded-xl bg-amber-950/20 border border-amber-500/20 p-3">
          <p className="text-[10px] text-amber-300/80 font-bold leading-relaxed text-center">
            AXF y FRJ son créditos de uso interno. No representan dinero, una inversión,
            un saldo retirable ni un valor futuro garantizado.
          </p>
        </div>

        {/* === COMPRAR AXOFICHAS — Mercado Pago === */}
        <div className="mt-4 pt-4 border-t border-yellow-500/20">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-sm">💳</span>
            <span className="text-xs font-black text-yellow-300 uppercase tracking-wide">
              Comprar Axofichas
            </span>
            <span className="text-[9px] text-slate-500">· Mercado Pago</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {MP_PACKS.map((pack) => (
              <div
                key={pack.axf}
                className={`relative flex flex-col gap-2 rounded-2xl p-3 border ${
                  pack.best
                    ? 'bg-yellow-950/20 border-yellow-500/40 shadow-[0_0_12px_rgba(234,179,8,0.10)]'
                    : 'bg-slate-900/60 border-slate-800/70'
                }`}
              >
                {pack.best && (
                  <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-yellow-500 text-slate-950 font-black text-[7px] px-2 py-0.5 rounded-full uppercase tracking-wider whitespace-nowrap border border-yellow-300/50">
                    Mejor valor
                  </span>
                )}
                <div className="text-center pt-1">
                  <div className="text-yellow-400 font-black text-xl leading-none">
                    💎 {pack.axf}
                  </div>
                  <div className="text-[9px] text-slate-500 font-semibold">AXF</div>
                  <div className="text-white font-bold text-sm mt-1">
                    ${pack.mxn} MXN
                  </div>
                </div>
                <button
                  onClick={() => { void handleMpCheckout(pack.axf); }}
                  disabled={mpLoading !== null}
                  aria-label={`Comprar ${pack.axf} AXF por $${pack.mxn} MXN con Mercado Pago`}
                  className="w-full py-2 bg-gradient-to-r from-[#009EE3] to-[#00C8E0] hover:from-[#007EC0] hover:to-[#009EE3] text-white font-black text-[9px] uppercase tracking-wide rounded-xl transition-all active:scale-[0.97] disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-1 shadow-sm"
                >
                  {mpLoading === pack.axf ? (
                    <span className="inline-block w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>💳 Pagar</>
                  )}
                </button>
              </div>
            ))}
          </div>
          <p className="text-[9px] text-slate-600 text-center mt-2 leading-relaxed">
            Tarjeta · SPEI · OXXO · Transferencia — via Mercado Pago
          </p>
        </div>
      </div>

      {/* === FILAS DE CATEGORÍAS (STACK VERTICAL) === */}
      {productPolicyLoading ? (
        <div className="flex flex-col gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="w-full h-[82px] rounded-3xl bg-slate-900/70 animate-pulse border border-slate-800/50"
            />
          ))}
        </div>
      ) : (
      <div className="flex flex-col gap-4">
        {/* ROW 1: LOS SOBRES */}
        <button
          disabled={!canBrowseRandomCatalog}
          onClick={() => canBrowseRandomCatalog && setSobresDrawerAbierto(true)}
          className={`w-full text-left bg-gradient-to-r from-slate-950 via-purple-950/20 to-slate-950 border border-purple-500/20 rounded-3xl p-4 flex items-center justify-between transition-all duration-300 group shadow-[0_0_20px_rgba(0,0,0,0.4)] ${
            canBrowseRandomCatalog
              ? 'hover:via-purple-950/40 hover:border-purple-500/50 active:scale-[0.98] cursor-pointer'
              : 'opacity-55 cursor-not-allowed'
          }`}
        >
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 bg-gradient-to-br from-purple-500 to-indigo-600 rounded-2xl flex items-center justify-center text-3xl shadow-lg shadow-purple-500/20 group-hover:scale-105 transition-transform duration-300 shrink-0">
              📦
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-lg sm:text-xl font-black italic uppercase text-white tracking-tight leading-none mb-1">
                  Los Sobres
                </h4>
                <span className="bg-gradient-to-r from-pink-500 to-[#E4007C] text-white font-black text-[8px] tracking-wider px-2 py-0.5 rounded-full shadow-md uppercase">
                  {canBrowseRandomCatalog ? 'Contenido aleatorio' : 'Desactivado por configuración'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {canBrowseRandomCatalog
                  ? 'Sobres de cartas con contenido aleatorio'
                  : 'Las compras aleatorias no están habilitadas'}
              </p>
            </div>
          </div>
          <div className="w-8 h-8 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 group-hover:bg-purple-500 group-hover:text-white transition-all">
            <ChevronRight size={16} />
          </div>
        </button>

        {/* ROW 2: LOS WEBITOS */}
        <button
          disabled={!canBuyRandomWithAxf}
          onClick={() => canBuyRandomWithAxf && setWebitosDrawerAbierto(true)}
          className={`w-full text-left bg-gradient-to-r from-slate-950 to-slate-950 rounded-3xl p-4 flex items-center justify-between transition-all duration-300 group shadow-[0_0_20px_rgba(0,0,0,0.4)] ${
            !canBuyRandomWithAxf
              ? 'via-slate-900/20 border border-slate-700/40 opacity-55 cursor-not-allowed'
              : sinNidosGlobal
              ? 'via-red-950/20 hover:via-red-950/30 border border-red-500/25 hover:border-red-500/40'
              : 'via-pink-950/20 hover:via-pink-950/40 border border-pink-500/20 hover:border-pink-500/50 active:scale-[0.98] cursor-pointer'
          }`}
        >
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 bg-gradient-to-br from-pink-500 to-rose-600 rounded-2xl flex items-center justify-center text-3xl shadow-lg shadow-pink-500/20 group-hover:scale-105 transition-transform duration-300 shrink-0">
              🥚
            </div>
            <div>
              <div className="flex items-center gap-2 mb-1">
                <h4 className="text-lg sm:text-xl font-black italic uppercase text-white tracking-tight leading-none">
                  Los Webitos
                </h4>
                {sinNidosGlobal && (
                  <span className="bg-red-500/20 border border-red-500/40 text-red-400 font-black text-[7px] px-2 py-0.5 rounded-full uppercase tracking-wider animate-pulse">
                    🔒 Sin nidos
                  </span>
                )}
                {!canBuyRandomWithAxf && (
                  <span className="bg-slate-700/50 border border-slate-600/40 text-slate-300 font-black text-[7px] px-2 py-0.5 rounded-full uppercase tracking-wider">
                    Desactivado por configuración
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                {canBuyRandomWithAxf
                  ? 'Adopta un axolotito con créditos internos'
                  : 'El catálogo de adopción no está habilitado'}
              </p>
            </div>
          </div>
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all ${
            sinNidosGlobal
              ? 'bg-red-500/10 border border-red-500/20 text-red-400 group-hover:bg-red-500 group-hover:text-white'
              : 'bg-pink-500/10 border border-pink-500/20 text-pink-400 group-hover:bg-pink-500 group-hover:text-white'
          }`}>
            <ChevronRight size={16} />
          </div>
        </button>

        {/* ROW 2.5: BAZAR DEL CENOTE (decoración de cueva, FRJ) */}
        <button
            disabled={!canSpendFrj}
            onClick={() => canSpendFrj && setDecorDrawerAbierto(true)}
            className={`w-full text-left bg-gradient-to-r from-slate-950 via-teal-950/20 to-slate-950 border border-teal-500/20 rounded-3xl p-4 flex items-center justify-between transition-all duration-300 group shadow-[0_0_20px_rgba(0,0,0,0.4)] ${
              canSpendFrj
                ? 'hover:via-teal-950/40 hover:border-teal-500/50 active:scale-[0.98] cursor-pointer'
                : 'opacity-55 cursor-not-allowed'
            }`}
          >
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 bg-gradient-to-br from-teal-500 to-emerald-600 rounded-2xl flex items-center justify-center text-3xl shadow-lg shadow-teal-500/20 group-hover:scale-105 transition-transform duration-300 shrink-0">
                🏺
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-lg sm:text-xl font-black italic uppercase text-white tracking-tight leading-none mb-1">
                    Bazar del Cenote
                  </h4>
                  <span className="bg-gradient-to-r from-teal-500 to-emerald-500 text-white font-black text-[8px] tracking-wider px-2 py-0.5 rounded-full shadow-md uppercase">
                    FRJ
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  {canSpendFrj
                    ? 'Decoración cosmética con créditos internos'
                    : 'Las compras cosméticas no están habilitadas'}
                </p>
              </div>
            </div>
            <div className="w-8 h-8 rounded-xl bg-teal-500/10 border border-teal-500/20 flex items-center justify-center text-teal-400 group-hover:bg-teal-500 group-hover:text-white transition-all">
              <ChevronRight size={16} />
            </div>
        </button>

        {/* ROW 3: EL CENOTE MÍSTICO */}
        <button
          disabled={!reciclonEnabled}
          onClick={() => reciclonEnabled && setStoreTab('reciclon')}
          className={`w-full text-left bg-gradient-to-r from-slate-950 via-emerald-950/20 to-slate-950 border rounded-3xl p-4 flex items-center justify-between transition-all duration-300 group shadow-[0_0_20px_rgba(0,0,0,0.4)] ${
            reciclonEnabled
              ? 'hover:via-emerald-950/40 border-emerald-500/20 hover:border-emerald-500/50 active:scale-[0.98] cursor-pointer'
              : 'border-slate-700/40 opacity-55 cursor-not-allowed'
          }`}
        >
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-2xl flex items-center justify-center text-3xl shadow-lg shadow-emerald-500/20 group-hover:scale-105 transition-transform duration-300 shrink-0">
              ♻️
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-lg sm:text-xl font-black italic uppercase text-white tracking-tight leading-none mb-1">
                  El Reciclón
                </h4>
                <span className="bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-black text-[8px] tracking-wider px-2 py-0.5 rounded-full shadow-md uppercase">
                  {reciclonEnabled ? 'NUEVO' : 'Desactivado por configuración'}
                </span>
              </div>
              <p className="text-xs text-slate-400">Recicla duplicados por cartas</p>
            </div>
          </div>
          <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 group-hover:bg-emerald-500 group-hover:text-white transition-all">
            <ChevronRight size={16} />
          </div>
        </button>

        {/* ROW 4: EL TRUEQUE */}
        <button
          disabled={!playerMarketplaceEnabled}
          onClick={() => playerMarketplaceEnabled && setStoreTab('market')}
          className={`w-full text-left bg-gradient-to-r from-slate-950 via-orange-950/20 to-slate-950 border border-orange-500/20 rounded-3xl p-4 flex items-center justify-between transition-all duration-300 group shadow-[0_0_20px_rgba(0,0,0,0.4)] relative overflow-hidden ${
            playerMarketplaceEnabled
              ? 'hover:via-orange-950/40 hover:border-orange-500/50 active:scale-[0.98] cursor-pointer'
              : 'opacity-55 cursor-not-allowed'
          }`}
        >
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 bg-gradient-to-br from-orange-400 to-amber-600 rounded-2xl flex items-center justify-center text-3xl shadow-lg shadow-orange-500/20 group-hover:scale-105 transition-transform duration-300 shrink-0">
              🤝
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-lg sm:text-xl font-black italic uppercase text-white tracking-tight leading-none mb-1">
                  El Trueque
                </h4>
                <span className="bg-gradient-to-r from-orange-500 to-amber-500 text-white font-black text-[7px] tracking-wider px-2 py-0.5 rounded-full shadow-md uppercase">
                  {playerMarketplaceEnabled ? 'P2P · ENTRE USUARIOS' : 'PRÓXIMAMENTE'}
                </span>
              </div>
              <p className="text-xs text-slate-400 text-ellipsis overflow-hidden whitespace-nowrap max-w-[240px] sm:max-w-xs">
                {playerMarketplaceEnabled
                  ? 'Intercambia artículos digitales bajo las reglas del mercado.'
                  : 'El mercado entre usuarios permanece desactivado.'}
              </p>
            </div>
          </div>
          <div className="w-8 h-8 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400 group-hover:bg-orange-500 group-hover:text-white transition-all">
            <ChevronRight size={16} />
          </div>
        </button>
      </div>
      )}

      {/* === BOTTOM SHEET: BAZAR DEL CENOTE (decoraciones) === */}
      <BottomSheet open={decorDrawerAbierto && canSpendFrj} onClose={() => setDecorDrawerAbierto(false)} accent="#14b8a6">
        <div className="p-6">
          <div className="flex justify-between items-center mb-2">
            <h3 className="text-xl sm:text-2xl font-black text-teal-400 tracking-tight uppercase flex items-center gap-2">
              <span>🏺</span> Bazar del Cenote
            </h3>
            <button
              onClick={() => setDecorDrawerAbierto(false)}
              className="text-slate-400 hover:text-white p-2 rounded-full hover:bg-slate-800 cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>
          <p className="text-xs text-slate-500 mb-5">
            Decoración para la sala de tu cueva — se equipa desde el Santuario.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {decoraciones.length === 0 && (
              <div className="col-span-2 text-center py-8">
                <p className="text-slate-500 font-bold text-sm">Aún no hay decoraciones a la venta</p>
              </div>
            )}
            {decoraciones.map((deco) => {
              const rareza = (deco.rarity || 'common').toLowerCase();
              const rarezaLabel: Record<string, string> = {
                common: 'Común', rare: 'Raro', epic: 'Épico', legendary: 'Legendario',
              };
              const rarezaBadge: Record<string, string> = {
                common: 'bg-gray-600/60 text-gray-200',
                rare: 'bg-blue-600/60 text-blue-100',
                epic: 'bg-purple-600/60 text-purple-100',
                legendary: 'bg-amber-500/70 text-amber-950',
              };
              const precioFrj = deco.price_gal ?? 0;
              const agotado =
                deco.max_per_user != null && (deco.user_owned ?? 0) >= deco.max_per_user;
              return (
                <div
                  key={deco.id}
                  className="bg-slate-950/80 border border-teal-500/20 hover:border-teal-500/40 p-3 rounded-2xl flex items-center gap-3 transition-all"
                >
                  <span className="text-3xl shrink-0">
                    {deco.item_metadata?.emoji || '🏺'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold text-white truncate">{sanitizeName(deco.name).clean}</span>
                      {sanitizeName(deco.name).is1raEdicion && (
                        <span className="shrink-0 bg-amber-500/20 border border-amber-500/40 text-amber-400 font-black text-[7px] px-1 py-0.5 rounded-full uppercase tracking-wider">1ra Ed.</span>
                      )}
                      <span className={`px-1.5 rounded-full text-[8px] font-black uppercase shrink-0 ${rarezaBadge[rareza] ?? rarezaBadge.common}`}>
                        {rarezaLabel[rareza] ?? rareza}
                      </span>
                    </div>
                    {deco.description && (
                      <p className="text-[10px] text-slate-500 truncate">{deco.description}</p>
                    )}
                  </div>
                  <HoldButton
                    variant="amber"
                    label={agotado ? 'Agotado' : `🪙 ${precioFrj} FRJ`}
                    sublabel={agotado ? 'Máximo alcanzado' : 'Mantén presionado para confirmar'}
                    disabled={agotado || !canSpendFrj}
                    className="shrink-0"
                    onConfirm={() => {
                      requestPurchase(deco.id, 'frijolito');
                    }}
                  />
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-[9px] text-slate-600 text-center leading-relaxed">
            FRJ son créditos de uso interno · no representan dinero ni valor retirable
          </p>
        </div>
      </BottomSheet>

      {/* === BOTTOM SHEET: SOBRES === */}
      <BottomSheet open={sobresDrawerAbierto && canBrowseRandomCatalog} onClose={() => setSobresDrawerAbierto(false)} accent="#818CF8">
        <div className="p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-xl sm:text-2xl font-black text-purple-400 tracking-tight uppercase flex items-center gap-2">
              <span>📦</span> Tienda de Sobres
            </h3>
            <button
              onClick={() => setSobresDrawerAbierto(false)}
              className="text-slate-400 hover:text-white p-2 rounded-full hover:bg-slate-800 cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {items.filter((i) => i.item_type?.toLowerCase() === 'booster').length === 0 && (
              <div className="col-span-2 text-center py-10">
                <span className="text-3xl block mb-2">📦</span>
                <p className="text-slate-500 font-bold text-sm">No hay sobres disponibles ahora</p>
              </div>
            )}
            {items
              .filter((i) => i.item_type?.toLowerCase() === 'booster')
              .map((booster) => {
                const vendidos = booster.total_sold || 0;
                const maxSupply = booster.max_supply ?? 0;
                const porcentaje = maxSupply > 0 ? (vendidos / maxSupply) * 100 : 0;
                const theme = booster.item_metadata?.pack_theme || 'pure';
                const isFoil = theme === 'foil';

                let themeBorder = 'border-slate-800 hover:border-slate-700';
                let themeGlow = 'from-slate-800 to-slate-950';
                if (theme === 'fiesta') {
                  themeBorder = 'border-[#E4007C]/40 hover:border-[#E4007C]';
                  themeGlow = 'from-[#E4007C] to-purple-950';
                } else if (theme === 'nido') {
                  themeBorder = 'border-emerald-500/40 hover:border-emerald-500';
                  themeGlow = 'from-emerald-600 to-slate-950';
                } else if (theme === 'cosmos') {
                  themeBorder = 'border-[#818CF8]/40 hover:border-[#818CF8]';
                  themeGlow = 'from-indigo-900 to-purple-950';
                } else if (theme === 'foil') {
                  themeBorder = 'border-amber-400/50 hover:border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.2)]';
                  themeGlow = 'from-amber-400 via-fuchsia-500 to-purple-600';
                } else {
                  themeBorder = 'border-purple-500/40 hover:border-purple-500';
                  themeGlow = 'from-purple-900 to-slate-950';
                }

                return (
                  <div
                    key={booster.id}
                    className={`bg-slate-950/80 border p-4 rounded-3xl relative overflow-hidden group transition-all duration-300 ${themeBorder} ${
                      isFoil
                        ? 'bg-gradient-to-b from-purple-950/35 via-slate-950 to-slate-950 shadow-[0_0_30px_rgba(245,158,11,0.18)] border-2 border-amber-400/80'
                        : ''
                    }`}
                  >
                    {isFoil && (
                      <div className="absolute top-2.5 right-2.5 bg-amber-400 text-slate-950 font-black text-[7px] px-1.5 py-0.5 rounded uppercase tracking-widest border border-amber-200 z-10 animate-pulse">
                        ¡100 al Mes!
                      </div>
                    )}

                    <div className="flex items-start gap-4">
                      <div
                        className={`w-16 h-16 shrink-0 bg-gradient-to-br ${themeGlow} rounded-2xl flex items-center justify-center text-3xl shadow-md group-hover:scale-105 transition-transform relative overflow-hidden`}
                      >
                        {isFoil && (
                          <>
                            <span className="absolute top-0.5 right-0.5 text-[8px] animate-bounce">
                              ✨
                            </span>
                            <span className="absolute bottom-0.5 bg-amber-400 text-slate-950 text-[6px] font-black px-1 rounded-full uppercase tracking-wider scale-90 border border-amber-200">
                              FOIL
                            </span>
                          </>
                        )}
                        📦
                      </div>
                      <div className="flex-1 min-w-0">
                        {(() => {
                          const { clean: boosterName, is1raEdicion } = sanitizeName(booster.name);
                          return (
                            <div className="flex items-center gap-1.5 mb-1">
                              <h4
                                className={`font-bold text-md leading-tight truncate ${
                                  isFoil
                                    ? 'text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-fuchsia-300 to-purple-300 font-extrabold'
                                    : 'text-white'
                                }`}
                              >
                                {boosterName}
                              </h4>
                              {is1raEdicion && (
                                <span className="shrink-0 bg-amber-500/20 border border-amber-500/40 text-amber-400 font-black text-[7px] px-1.5 py-0.5 rounded-full uppercase tracking-wider whitespace-nowrap">
                                  1ra Ed.
                                </span>
                              )}
                            </div>
                          );
                        })()}
                        <p className="text-[10px] text-slate-400 leading-tight mb-1 line-clamp-2 h-7">
                          {booster.description}
                        </p>
                        <p className="text-[8px] text-slate-500 italic mb-1 leading-tight">
                          {booster.guarantee_es ?? 'Garantizado: al menos 1 carta Rara o superior por sobre'}
                        </p>

                        {/* Tabla de probabilidades — Play Store compliance */}
                        {Array.isArray(booster.drop_odds) && booster.drop_odds.length > 0 && (
                          <div className="mb-2 flex flex-wrap gap-x-1.5 gap-y-0.5">
                            {booster.drop_odds.map((odd) => (
                              <span key={odd.rarity} className="text-[7px] font-bold text-slate-400 leading-none">
                                <span className="text-slate-300">{odd.label_es}</span>
                                {' '}{odd.percent}%
                                <span className="text-slate-700 ml-1">·</span>
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="mb-3">
                          <div className="flex justify-between text-[8px] mb-1 text-slate-400 font-semibold">
                            <span>
                              Quedan: {maxSupply - vendidos} / {maxSupply}
                            </span>
                          </div>
                          <div className="w-full bg-slate-800 h-1 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${
                                isFoil
                                  ? 'bg-gradient-to-r from-amber-400 via-fuchsia-500 to-purple-500 shadow-[0_0_10px_rgba(245,158,11,0.8)]'
                                  : 'bg-purple-500 shadow-[0_0_10px_rgba(168,85,247,0.8)]'
                              }`}
                              style={{ width: `${100 - porcentaje}%` }}
                            ></div>
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <HoldButton
                            variant="primary"
                            label={`💎 ${booster.price_axg} AXF`}
                            sublabel="Mantén presionado para confirmar"
                            disabled={!canBuyRandomWithAxf}
                            className="flex-1"
                            onConfirm={() => {
                              if (requestPurchase(booster.id, 'axoficha', true)) {
                                setSobresDrawerAbierto(false);
                              }
                            }}
                          />
                          {booster.price_gal && (
                            <HoldButton
                              variant="amber"
                              label={`🪙 ${booster.price_gal} FRJ`}
                              sublabel="Mantén presionado para confirmar"
                              disabled={!canBuyRandomWithFrj}
                              className="flex-1"
                              onConfirm={() => {
                                if (requestPurchase(booster.id, 'frijolito', true)) {
                                  setSobresDrawerAbierto(false);
                                }
                              }}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
          <p className="mt-4 text-[9px] text-slate-600 text-center leading-relaxed">
            AXF y FRJ son créditos de uso interno · contenido aleatorio · no representan dinero
          </p>
        </div>
      </BottomSheet>

      {/* === BOTTOM SHEET: WEBITOS === */}
      <BottomSheet open={webitosDrawerAbierto && canBuyRandomWithAxf} onClose={() => setWebitosDrawerAbierto(false)} accent="#E4007C">
        <div className="p-6">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-xl sm:text-2xl font-black text-[#E4007C] tracking-tight uppercase flex items-center gap-2">
              <span>🥚</span> Adopta tu Webito
            </h3>
            <button
              onClick={() => setWebitosDrawerAbierto(false)}
              className="text-slate-400 hover:text-white p-2 rounded-full hover:bg-slate-800 cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>

          <div className="flex flex-col gap-4">
            {sinNidosGlobal && (
              <div className="rounded-3xl bg-gradient-to-b from-red-950/50 via-slate-950 to-slate-950 border border-red-500/30 p-6 text-center shadow-[0_0_30px_rgba(239,68,68,0.07)]">
                <div className="w-20 h-20 mx-auto mb-4 rounded-3xl bg-gradient-to-br from-red-900/50 to-slate-900 border border-red-500/25 flex items-center justify-center text-5xl">
                  🔒
                </div>
                <h4 className="text-white font-black text-lg uppercase tracking-tight mb-2">
                  Sin nidos disponibles
                </h4>
                <p className="text-sm text-slate-400 leading-relaxed mb-2 max-w-sm mx-auto">
                  Tu cenote tiene{' '}
                  <span className="text-white font-bold">
                    {ocupadosTotal} / {maxNidos ?? 1}
                  </span>{' '}
                  espacios ocupados
                  {(totalAxolotitosHatched ?? 0) > 0 && (
                    <span className="text-slate-500">
                      {' '}({totalAxolotitosHatched} dormitorio{(totalAxolotitosHatched ?? 0) !== 1 ? 's' : ''} + {totalEggsInInventory ?? 0} nido{(totalEggsInInventory ?? 0) !== 1 ? 's' : ''})
                    </span>
                  )}
                  . Eclosiona un webito o expande tu Cenote para liberar espacio.
                </p>
                <p className="text-[10px] text-red-400/70 mb-4 font-semibold uppercase tracking-wide animate-pulse">
                  No puedes adoptar más webitos hasta liberar un nido
                </p>

                {/* Bloque de compra: expandir Cenote */}
                {nextCaveLevel && (
                  <div className="w-full bg-emerald-950/30 border border-emerald-500/25 rounded-2xl p-4 mb-4 text-left">
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="text-base">🏔️</span>
                      <span className="text-xs font-black text-emerald-400 uppercase tracking-wide">
                        Expande tu Cenote
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed mb-3">
                      Desbloquea{' '}
                      <span className="text-white font-bold">{nextCaveLevel.name}</span>{' '}
                      y obtén{' '}
                      <span className="text-emerald-300 font-bold">{nextCaveLevel.spots} nidos</span>.
                    </p>
                    {firstCavePath ? (
                      <div className="flex items-center justify-between">
                        <span className="text-yellow-400 font-black text-sm">
                          {firstCavePath.cost_frj
                            ? `🪙 ${firstCavePath.cost_frj} FRJ`
                            : firstCavePath.cost_axg
                            ? `💎 ${firstCavePath.cost_axg} AXF`
                            : ''}
                        </span>
                        <button
                          onClick={() => {
                            setWebitosDrawerAbierto(false);
                            cambiarTab('santuario');
                          }}
                          className="py-2 px-4 bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-600 hover:to-teal-600 text-white font-black text-[10px] uppercase tracking-wider rounded-xl transition-all shadow-md shadow-emerald-900/30 active:scale-[0.98]"
                        >
                          Ir al Santuario
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          setWebitosDrawerAbierto(false);
                          cambiarTab('santuario');
                        }}
                        className="w-full py-2.5 bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-600 hover:to-teal-600 text-white font-black text-[10px] uppercase tracking-wider rounded-xl transition-all shadow-md shadow-emerald-900/30 active:scale-[0.98]"
                      >
                        Ver cómo desbloquear
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    onClick={() => {
                      setWebitosDrawerAbierto(false);
                      cambiarTab('santuario');
                    }}
                    className="flex-1 py-3.5 bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-600 hover:to-teal-600 text-white font-black text-xs uppercase tracking-wider rounded-2xl transition-all shadow-lg shadow-emerald-900/30 active:scale-[0.98]"
                  >
                    🥚 Ir al Nido
                  </button>
                  <button
                    onClick={() => setWebitosDrawerAbierto(false)}
                    className="flex-1 py-3.5 bg-slate-800/60 hover:bg-slate-800 border border-slate-700/50 text-slate-300 font-black text-xs uppercase tracking-wider rounded-2xl transition-all active:scale-[0.98]"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            )}
            {items.filter((i) => i.item_type?.toLowerCase() === 'egg').length === 0 && (
              <div className="text-center py-10">
                <span className="text-3xl block mb-2">🥚</span>
                <p className="text-slate-500 font-bold text-sm">No hay webitos disponibles ahora</p>
              </div>
            )}
            {items
              .filter((i) => i.item_type?.toLowerCase() === 'egg')
              .map((egg) => {
                const adoptados = egg.total_sold || 0;
                const limiteUsuario = egg.user_owned || 0;
                const maxSupply = egg.max_supply ?? 0;
                const porcentaje = maxSupply > 0 ? (adoptados / maxSupply) * 100 : 0;
                const limiteAlcanzado = limiteUsuario >= 7;
                const isAstral = egg.item_metadata?.is_astral;
                const totalNidosMax = maxNidos ?? 1;
                const totalHuevos = totalEggsInInventory ?? 0;
                const ocupadosCard = totalHuevos + (totalAxolotitosHatched ?? 0);
                const sinNidos = ocupadosCard >= totalNidosMax;

                const cardBg = isAstral
                  ? 'bg-gradient-to-b from-indigo-950/60 via-slate-950 to-slate-950 border-2 border-amber-400/80 shadow-[0_0_30px_rgba(245,158,11,0.25)]'
                  : 'bg-slate-950/80 border border-[#E4007C]/40';

                const headerGrad = isAstral
                  ? 'bg-gradient-to-b from-amber-400/20 to-transparent'
                  : 'bg-gradient-to-b from-[#E4007C]/10 to-transparent';

                const iconBg = isAstral
                  ? 'bg-gradient-to-br from-amber-400 via-fuchsia-500 to-indigo-600 shadow-amber-500/40 border border-amber-300/30'
                  : 'bg-gradient-to-br from-[#E4007C] to-purple-800 shadow-[#E4007C]/25';

                const nameColor = isAstral
                  ? 'text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-fuchsia-300 to-cyan-200 font-extrabold'
                  : 'text-white font-extrabold';

                const progressBg = isAstral
                  ? 'bg-gradient-to-r from-amber-400 via-fuchsia-500 to-indigo-500 shadow-[0_0_10px_rgba(245,158,11,0.8)]'
                  : 'bg-[#E4007C] shadow-[0_0_10px_rgba(228,0,124,0.8)]';

                const limitColor = isAstral ? 'text-amber-400' : 'text-[#FF8DA1]';

                return (
                  <div
                    key={egg.id}
                    className={`p-5 rounded-3xl relative overflow-hidden group flex flex-col items-center text-center animate-in fade-in ${cardBg}`}
                  >
                    <div
                      className={`absolute inset-x-0 top-0 h-24 pointer-events-none ${headerGrad}`}
                    ></div>

                    {isAstral && (
                      <div className="absolute top-3 left-3 bg-amber-400 text-slate-950 font-black text-[9px] px-2 py-0.5 rounded-full tracking-widest uppercase shadow-md border border-amber-200 z-10">
                        ★ Astral ★
                      </div>
                    )}

                    <div
                      className={`w-24 h-24 rounded-3xl flex items-center justify-center text-5xl shadow-lg mb-4 group-hover:scale-105 transition-transform animate-pulse relative ${iconBg}`}
                    >
                      {isAstral && (
                        <>
                          <span className="absolute top-1 right-1 text-sm select-none z-10 filter drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)] animate-bounce">
                            👑
                          </span>
                          <span
                            className="absolute text-amber-200 animate-spin"
                            style={{ top: '8%', left: '8%', fontSize: 14 }}
                          >
                            ✦
                          </span>
                          <span className="absolute bottom-1 bg-amber-400 text-slate-950 text-[8px] font-black px-1.5 py-0.5 rounded-full tracking-widest uppercase shadow-md border border-amber-200">
                            VIP
                          </span>
                        </>
                      )}
                      🥚
                    </div>

                    {(() => {
                      const { clean: eggCleanName, is1raEdicion: eggIs1ra } = sanitizeName(egg.name);
                      return (
                        <div className="flex items-center justify-center gap-1.5 mb-1">
                          <h4 className={`text-lg ${nameColor}`}>{eggCleanName}</h4>
                          {eggIs1ra && (
                            <span className="bg-amber-500/20 border border-amber-500/40 text-amber-400 font-black text-[7px] px-1.5 py-0.5 rounded-full uppercase tracking-wider whitespace-nowrap">
                              1ra Ed.
                            </span>
                          )}
                        </div>
                      );
                    })()}
                    <p className="text-xs text-slate-400 leading-relaxed mb-4 max-w-xs">
                      {egg.description}
                    </p>

                    <div className="w-full mb-5 max-w-xs bg-slate-900/60 p-3 rounded-2xl border border-slate-800/85">
                      <div className="flex justify-between text-[10px] mb-1.5 text-slate-300 font-bold">
                        <span>
                          Adoptados:{' '}
                          <span className="text-white">
                            {adoptados} / {maxSupply}
                          </span>
                        </span>
                        <span className={limitColor}>Límite: {limiteUsuario}/7</span>
                      </div>
                      <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${progressBg}`}
                          style={{ width: `${porcentaje}%` }}
                        ></div>
                      </div>
                      <div className="flex justify-between text-[10px] mt-2.5 text-slate-300 font-bold border-t border-slate-800/50 pt-2">
                        <span>
                          Cenote:{' '}
                          <span className="text-white">
                            {ocupadosCard} / {totalNidosMax}
                          </span>
                          {(totalAxolotitosHatched ?? 0) > 0 && (
                            <span className="text-slate-500 font-normal ml-1">
                              ({totalAxolotitosHatched} dorm.)
                            </span>
                          )}
                        </span>
                        {sinNidos ? (
                          <span className="text-red-400 font-black uppercase tracking-wider animate-pulse text-[9px]">
                            ⚠️ Lleno
                          </span>
                        ) : (
                          <span className="text-emerald-400 font-bold">
                            ✓ Nido libre
                          </span>
                        )}
                      </div>
                    </div>

                    {limiteAlcanzado ? (
                      <button
                        disabled
                        className="w-full max-w-xs py-3.5 text-slate-500 font-black rounded-xl uppercase tracking-widest text-xs bg-slate-800 border border-slate-800 cursor-not-allowed shadow-none"
                      >
                        Límite alcanzado (Máx 7)
                      </button>
                    ) : sinNidos ? (
                      <button
                        disabled
                        className="w-full max-w-xs py-3.5 text-red-400/80 font-black rounded-xl uppercase tracking-widest text-xs bg-red-950/20 border border-red-900/30 cursor-not-allowed shadow-[0_0_15px_rgba(239,68,68,0.05)]"
                      >
                        Sin nidos libres
                      </button>
                    ) : (
                      <HoldButton
                        variant={isAstral ? 'amber' : 'primary'}
                        label={`Adoptar por ${egg.price_axg} AXF`}
                        sublabel="Mantén presionado para confirmar"
                        disabled={!canBuyRandomWithAxf}
                        className="w-full max-w-xs"
                        onConfirm={() => {
                          if (requestPurchase(egg.id, 'axoficha')) {
                            setWebitosDrawerAbierto(false);
                          }
                        }}
                      />
                    )}
                  </div>
                );
              })}
          </div>
          <p className="mt-4 text-[9px] text-slate-600 text-center leading-relaxed">
            AXF son créditos de uso interno · sin retiro · no representan dinero
          </p>
        </div>
      </BottomSheet>

      {/* CryptoCheckout — flag de build + política de producto */}
      {ENABLE_CRYPTO && cryptoCheckoutOpen && cryptoCheckoutEnabled && (
        <CryptoCheckout
          userId={userId}
          token={token}
          onClose={() => setCryptoCheckoutOpen(false)}
          onSuccess={() => {
            recargarSaldos();
            setCryptoCheckoutOpen(false);
          }}
        />
      )}
    </div>
  );
}
