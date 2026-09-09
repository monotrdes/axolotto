"use client";

/**
 * F4 — GameTable: contenedor de la partida activa.
 * Monta el wrapper correcto según state.game.kind.
 * Vive en fixed inset-x-0 top-14 bottom-[72px] z-[var(--z-sheet)] como el LegacyPanel.
 */

import React, { useState } from "react";
import { useWorld } from "@/state/WorldStateContext";
import { useSession } from "@/context/SessionContext";
import { useProductPolicy } from "@/hooks/useProductPolicy";
import CpuGameWrapper from "@/components/CpuGameWrapper";
import ManualGameWrapper from "@/components/multiplayer/ManualGameWrapper";
import AutoGameWrapper from "@/components/multiplayer/AutoGameWrapper";

// ponytail: allCards y playerBoards se necesitan para CPU/Auto; se pasan vacíos por ahora
// desde el hook; el GameTable los recibe como props.
export interface GameTableProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  allCards: any[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  playerBoards: any[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  axolotitos: any[];
  refreshBalances: () => Promise<void>;
}

export default function GameTable({ allCards, playerBoards, axolotitos, refreshBalances }: GameTableProps) {
  const { state, dispatch } = useWorld();
  const { token, userId } = useSession();
  const { capabilities } = useProductPolicy();
  const paidEntriesEnabled = capabilities.gameplay.paid_entries;
  const freePlayEnabled = !paidEntriesEnabled;

  const [replay, setReplay] = useState(0);
  const [recallRequested, setRecallRequested] = useState(false);
  const [recalling, setRecalling] = useState(false);

  const game = state.game;
  if (!game || game.kind === "settling") return null;

  const done = () => {
    dispatch({ type: "SET_GAME", game: null });
    void refreshBalances();
  };

  const axo = axolotitos.find((a: { id: string | number }) => String(a.id) === String(game.axoId)) ?? null;

  if (game.kind === "cpu") {
    // ponytail: board var reserved for F5 3D mesa anchor
    void playerBoards.find((b: { id: number }) => b.id === game.boardId);
    return (
      <div className="fixed inset-x-0 top-14 bottom-[72px] z-[var(--z-sheet)] overflow-y-auto overscroll-contain">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 pb-8">
          <CpuGameWrapper
            key={replay}
            userId={userId}
            token={token}
            selectedAxo={axo}
            selectedBoardId={game.boardId}
            playerBoards={playerBoards}
            allCards={allCards}
            selectedRoom={game.room}
            multiplier={paidEntriesEnabled ? ((game as { multiplier?: number }).multiplier ?? 1) : 1}
            paidEntriesEnabled={paidEntriesEnabled}
            freePlayEnabled={freePlayEnabled}
            onDone={done}
            onPlayAgainInPlace={() => setReplay((r) => r + 1)}
            onChangeBoard={done}
            onChangeAll={done}
          />
        </div>
      </div>
    );
  }

  if (game.kind === "solo") {
    return (
      <div className="fixed inset-x-0 top-14 bottom-[72px] z-[var(--z-sheet)] overflow-y-auto overscroll-contain">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 pb-8">
          <ManualGameWrapper
            roomId={game.roomId}
            axolotitoId={Number(game.axoId)}
            token={token}
            playMode="manual"
            onDone={done}
          />
        </div>
      </div>
    );
  }

  if (game.kind === "multi") {
    if (game.playMode === "manual") {
      return (
        <div className="fixed inset-x-0 top-14 bottom-[72px] z-[var(--z-sheet)] overflow-y-auto overscroll-contain">
          <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 pb-8">
            <ManualGameWrapper
              roomId={game.roomId}
              axolotitoId={Number(game.axoId)}
              token={token}
              playMode="manual"
              onDone={done}
            />
          </div>
        </div>
      );
    }
    return (
      <div className="fixed inset-x-0 top-14 bottom-[72px] z-[var(--z-sheet)] overflow-y-auto overscroll-contain">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 pb-8">
          <AutoGameWrapper
            axolotitoId={Number(game.axoId)}
            token={token}
            allCards={allCards}
            playerBoards={playerBoards}
            budget={(game as { budget?: number }).budget ?? 100}
            recallRequested={recallRequested}
            recalling={recalling}
            onRecall={() => {
              setRecalling(true);
              import("@/services/multiplayerService")
                .then((s) => s.recall(token, Number(game.axoId)))
                .then(() => setRecallRequested(true))
                .catch(() => {})
                .finally(() => setRecalling(false));
            }}
            escrowNotifs={[]}
            onDone={done}
          />
        </div>
      </div>
    );
  }

  // lobby: mostrar pantalla de espera mínima (la escena 3D es la UI principal)
  if (game.kind === "lobby") {
    return (
      <div className="fixed inset-x-0 top-14 bottom-[72px] z-[var(--z-sheet)] flex items-center justify-center pointer-events-none">
        <p className="text-slate-400 text-sm font-bold animate-pulse">Esperando jugadores…</p>
      </div>
    );
  }

  return null;
}
