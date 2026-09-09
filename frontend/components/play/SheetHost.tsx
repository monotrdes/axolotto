"use client";
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { useWorld } from "@/state/WorldStateContext";
import { useSession } from "@/context/SessionContext";
import { useProductPolicy } from "@/hooks/useProductPolicy";
import { routeLegacyTab } from "@/components/play/hotspotRouter";
import MpCheckoutSheet from "@/components/play/MpCheckoutSheet";
// Store.tsx eliminado en F2 — la tienda es ahora diegética en el Tianguis 3D
import EarnHub from "@/components/EarnHub";
import Santuario from "@/components/Santuario";
import PlayMode from "@/components/PlayMode";
import Rankings from "@/components/Rankings";
import Gashapon from "@/components/Gashapon";
import AmigosPage from "@/components/social/AmigosPage";
import VipModal, { type VipNotification } from "@/components/VipModal";
import SettingsModal from "@/components/SettingsModal";
import HostingSetupModal from "@/components/HostingSetupModal";
import { DecorSlotPanel } from "@/components/world/hud/DecorSlotPanel";
import dynamic from "next/dynamic";

const BoardEditor = dynamic(() => import("@/components/BoardEditor"), { ssr: false });
const ShippingForm = dynamic(() => import("@/components/collection/ShippingForm"), { ssr: false });
const TextSheet = dynamic(() => import("@/components/play/TextSheet"), { ssr: false });

export interface SheetHostExtras {
  onGameSessionChange: (active: boolean) => void;
  earningsQueue: number[];
  onEarningsSeen: () => void;
  logout: () => void;
  onResetTutorial: () => void;
  onQualityChange: () => void;
  onDecorChanged: () => void;
  onHostingCreated: () => void;
  onVipSuccess: (n: VipNotification) => void;
}

/** Contenedor de los paneles legacy: ocupa el hueco entre HUD y dock. */
function LegacyPanel({ children, onClose, closable }: { children: ReactNode; onClose: () => void; closable: boolean }) {
  return (
    <div className="fixed inset-x-0 top-14 bottom-[72px] z-[var(--z-sheet)] overflow-y-auto overscroll-contain bg-[#060610]/70 backdrop-blur-sm animate-tab-fade">
      {closable && (
        <button
          onClick={onClose}
          aria-label="Cerrar panel"
          className="fixed top-16 right-3 z-[var(--z-sheet)] min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-[#1C1C35]/90 border border-white/10 text-gray-300 hover:text-white active:scale-95"
        >
          <X size={18} />
        </button>
      )}
      <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 pb-8">{children}</div>
    </div>
  );
}

/** Renderiza el único sheet abierto (state.sheet). */
export default function SheetHost({ extras }: { extras: SheetHostExtras }) {
  const { state, dispatch } = useWorld();
  const { userId, token, balances, refreshBalances } = useSession();
  const { capabilities } = useProductPolicy();
  const sheet = state.sheet;
  const close = () => dispatch({ type: "CLOSE_SHEET" });
  const navigate = (tab: string) => routeLegacyTab(tab, dispatch);

  if (!sheet) return null;

  switch (sheet.kind) {
    case "mp-checkout":
      return <MpCheckoutSheet open onClose={close} />;
    case "vip":
      return capabilities.commerce.vip_sales ? (
        <VipModal isOpen onClose={close} token={token} userId={userId} balances={balances}
          recargarSaldos={refreshBalances} onVipSuccess={extras.onVipSuccess} />
      ) : null;
    case "settings":
      return (
        <SettingsModal isOpen onClose={close} onLogout={extras.logout}
          onResetTutorial={extras.onResetTutorial} onQualityChange={extras.onQualityChange} />
      );
    case "decor":
      return (
        <DecorSlotPanel isOpen onClose={close} slotId={sheet.slotId} token={token} userId={userId}
          onChanged={extras.onDecorChanged} />
      );
    case "hosting":
      return capabilities.gameplay.paid_entries ? (
        <HostingSetupModal token={token} isOpen onClose={close} onCreated={extras.onHostingCreated}
          tableSeats={sheet.seats} initialVisibility="friends" inviteNickname={sheet.inviteNickname} />
      ) : null;
    case "legacy": {
      const p = sheet.payload ?? {};
      const closable = !(sheet.tab === "jugar" && state.game !== null);
      const key = `${sheet.tab}:${JSON.stringify(p)}`;
      return (
        <LegacyPanel onClose={close} closable={closable}>
          <div key={key}>
            {/* tienda: F2 — redirige al Tianguis 3D; nunca debería llegar aquí */}
            {sheet.tab === "jugar" && (
              <PlayMode userId={userId} token={token} balances={balances} recargarSaldos={refreshBalances}
                earningsQueue={extras.earningsQueue} onEarningsSeen={extras.onEarningsSeen}
                onGameSessionChange={extras.onGameSessionChange} />
            )}
            {sheet.tab === "santuario" && (
              <Santuario userId={userId} token={token} cambiarTab={navigate} vipTier={balances?.vip_tier}
                initialSelectedSlotId={p.slot ?? null} onClearSelectedSlot={() => {}} />
            )}
            {sheet.tab === "rankings" && <Rankings userId={userId} token={token} cambiarTab={navigate} />}
            {sheet.tab === "amigos" && (
              <AmigosPage userId={userId} token={token} onNavigate={navigate}
                visitFriendId={p.visitFriendId ?? null} onVisitHandled={() => {}} />
            )}
            {sheet.tab === "gashapon" && (
              <Gashapon userId={userId} token={token} recargarSaldos={refreshBalances}
                balances={balances || { frijolitos: 0 }} />
            )}
            {sheet.tab === "gana" && <EarnHub token={token} userId={userId} onNavigate={navigate} />}
          </div>
        </LegacyPanel>
      );
    }
    // F3: Envío físico (BurnCeremony paso 3)
    case "burn-shipping":
      return (
        <div className="fixed inset-x-0 bottom-0 z-[var(--z-sheet)] animate-slide-up">
          <div className="bg-[#0f0f23] border-t border-white/10 rounded-t-2xl shadow-2xl p-5 max-w-lg mx-auto max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <p className="font-black text-white text-sm uppercase tracking-wider">Datos de Envío</p>
              <button
                onClick={close}
                aria-label="Cerrar"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <ShippingForm
              claimId={sheet.claimId}
              token={token}
              onDone={close}
            />
          </div>
        </div>
      );

    // F3: Editor de tablita (BoardEditor en fullscreen)
    case "board-editor":
      return (
        <div className="fixed inset-0 z-[var(--z-sheet)] bg-[#060610] overflow-y-auto overscroll-contain">
          <BoardEditor
            userId={userId}
            token={token}
            boardToEdit={sheet.boardId ? { id: sheet.boardId } : undefined}
            onClose={close}
            onSaved={() => {
              // Refetch inventario (extras.onInventoryChanged no existe aún — próxima fase)
              close();
            }}
            cambiarTab={(tab: string) => navigate(tab)}
          />
        </div>
      );

    // F3: Input de texto simple
    case "text":
      return (
        <TextSheet
          title={sheet.title}
          placeholder={sheet.placeholder}
          initial={sheet.initial}
          inputMode={sheet.inputMode}
          onSubmit={sheet.onSubmit}
          onClose={close}
        />
      );

    case "budget":
      return null;
  }
}
