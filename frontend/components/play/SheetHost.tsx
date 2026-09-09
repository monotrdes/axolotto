"use client";
import { useWorld } from "@/state/WorldStateContext";
import { useSession } from "@/context/SessionContext";
import MpCheckoutSheet from "@/components/play/MpCheckoutSheet";
import HostingSetupModal from "@/components/HostingSetupModal";
import dynamic from "next/dynamic";
import BudgetSheet from "@/components/play/BudgetSheet";
import type { VipNotification } from "@/types/vip";

const BoardEditor = dynamic(() => import("@/components/BoardEditor"), { ssr: false });
const ShippingForm = dynamic(() => import("@/components/collection/ShippingForm"), { ssr: false });
const TextSheet = dynamic(() => import("@/components/play/TextSheet"), { ssr: false });

export interface SheetHostExtras {
  earningsQueue: number[];
  onEarningsSeen: () => void;
  logout: () => void;
  onResetTutorial: () => void;
  onHostingCreated: () => void;
  onVipSuccess: (n: VipNotification) => void;
}

// F6b: routeLegacyTab still needed by BoardEditor's cambiarTab calls.
import { routeLegacyTab } from "@/components/play/hotspotRouter";

/** Renderiza el único sheet abierto (state.sheet). */
export default function SheetHost({ extras }: { extras: SheetHostExtras }) {
  const { state, dispatch } = useWorld();
  const { userId, token } = useSession();
  const sheet = state.sheet;
  const close = () => dispatch({ type: "CLOSE_SHEET" });
  const navigate = (tab: string) => routeLegacyTab(tab, dispatch);

  if (!sheet) return null;

  switch (sheet.kind) {
    case "mp-checkout":
      return <MpCheckoutSheet open onClose={close} />;
    case "hosting":
      return (
        <HostingSetupModal token={token} isOpen onClose={close} onCreated={extras.onHostingCreated}
          tableSeats={sheet.seats} initialVisibility="friends" inviteNickname={sheet.inviteNickname} />
      );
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
            onSaved={() => { close(); }}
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
      return <BudgetSheet />;
  }
}
