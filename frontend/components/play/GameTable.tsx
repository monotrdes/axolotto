"use client";

/**
 * F5 — GameTable: contenedor de la partida activa anclado a la mesa 3D.
 * - No-lite: lockCamera + focus("mesa-partida") + WorldAnchor inline al mesaObject.
 * - Lite: setUiPaused(true) + canvas visibility:hidden + fixed inset-0 sobre degradado.
 * Si el canvas/mesa aún no está listo, cae al contenedor fijo previo.
 */

import React, { useState, useEffect, useRef, type CSSProperties } from "react";
import * as THREE from "three";
import { useWorld } from "@/state/WorldStateContext";
import { useSession } from "@/context/SessionContext";
import { useProductPolicy } from "@/hooks/useProductPolicy";
import { isLiteTier } from "@/components/world3d/qualityTier";
import CpuGameWrapper from "@/components/CpuGameWrapper";
import ManualGameWrapper from "@/components/multiplayer/ManualGameWrapper";
import AutoGameWrapper from "@/components/multiplayer/AutoGameWrapper";
import type { GameCanvasHandle } from "@/components/world/GameCanvas";

export interface GameTableProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  allCards: any[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  playerBoards: any[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  axolotitos: any[];
  refreshBalances: () => Promise<void>;
  /** Ref al GameCanvas para anclar al mundo 3D y empujar datos de partida. */
  canvasRef?: React.RefObject<GameCanvasHandle | null>;
  /** Elemento host del canvas (div contenedor) para visibility:hidden en lite. */
  canvasHostRef?: React.RefObject<HTMLElement | null>;
}

// Reutilización: Vector3 compartido para proyecciones
const _wp = new THREE.Vector3();
const _ndc = new THREE.Vector3();

/**
 * Hook que suscribe a onAfterRender del engine y proyecta un Object3D
 * a coordenadas de pantalla, posicionando el div anchor.
 * Si el engine o el objeto no están listos, devuelve null (→ fallback fijo).
 */
function useMesaAnchor(
  canvas: GameCanvasHandle | null,
  offsetY: number,
  enabled: boolean,
) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const anchorReady = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    const engine = canvas?.engine?.();
    const mesaObj = canvas?.getMesaObject?.();
    if (!engine || !mesaObj) return;

    anchorReady.current = true;
    const el = wrapRef.current;
    if (!el) return;

    function update() {
      if (!el) return;
      mesaObj!.getWorldPosition(_wp);
      _wp.y += offsetY;
      _ndc.copy(_wp).project(engine!.camera);
      const x = (_ndc.x * 0.5 + 0.5) * window.innerWidth;
      const y = (1 - (_ndc.y * 0.5 + 0.5)) * window.innerHeight;
      const visible = _ndc.z > -1 && _ndc.z < 1 && x >= 0 && x <= window.innerWidth;
      el.style.visibility = visible ? "visible" : "hidden";
      el.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`;
    }

    engine.onAfterRender.add(update);
    update();
    return () => {
      engine.onAfterRender.delete(update);
      anchorReady.current = false;
    };
  }, [canvas, offsetY, enabled]);

  return wrapRef;
}

export default function GameTable({
  allCards,
  playerBoards,
  axolotitos,
  refreshBalances,
  canvasRef,
  canvasHostRef,
}: GameTableProps) {
  const { state, dispatch } = useWorld();
  const { token, userId } = useSession();
  const { capabilities } = useProductPolicy();
  const paidEntriesEnabled = capabilities.gameplay.paid_entries;
  const freePlayEnabled = !paidEntriesEnabled;

  const [replay, setReplay] = useState(0);
  const [recallRequested, setRecallRequested] = useState(false);
  const [recalling, setRecalling] = useState(false);

  // Lite tier detection (client only)
  const [isLite, setIsLite] = useState(false);
  useEffect(() => { setIsLite(isLiteTier()); }, []);

  const game = state.game;

  const canvas = canvasRef?.current ?? null;

  // ── F5: lockCamera + focus("mesa-partida") al montar (no-lite) ──
  useEffect(() => {
    if (!game || game.kind === "settling" || game.kind === "lobby") return;
    if (isLite) return; // lite maneja visibility en su propio efecto

    const engine = canvas?.engine?.();
    if (!engine) return;

    engine.lockCamera(true);
    canvas?.focus("mesa-partida");

    return () => {
      engine.lockCamera(false);
      canvas?.resetFocus();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.kind, isLite, canvas]);

  // ── F5: tier ligera — canvas visibility:hidden + setUiPaused ──
  useEffect(() => {
    if (!isLite) return;
    const engine = canvas?.engine?.();
    const host = canvasHostRef?.current;
    const hasGame = !!game && game.kind !== "settling" && game.kind !== "lobby";

    if (hasGame) {
      engine?.setUiPaused(true);
      if (host) host.style.visibility = "hidden";
    } else {
      engine?.setUiPaused(false);
      if (host) host.style.visibility = "";
    }

    return () => {
      engine?.setUiPaused(false);
      if (host) host.style.visibility = "";
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLite, !!game, game?.kind, canvas, canvasHostRef]);

  // Anchor al mesa object (no-lite)
  const anchorRef = useMesaAnchor(
    canvas,
    1.4,
    !isLite && !!game && game.kind !== "settling" && game.kind !== "lobby",
  );

  if (!game || game.kind === "settling") return null;

  const done = () => {
    dispatch({ type: "SET_GAME", game: null });
    // Limpiar mesa 3D
    canvas?.setTable?.([]);
    canvas?.setGriton?.(null);
    void refreshBalances();
  };

  const axo = axolotitos.find((a: { id: string | number }) => String(a.id) === String(game.axoId)) ?? null;

  // ── Contenedor según tier ──────────────────────────────────────────────────
  // Lite: fixed inset-0 sobre el degradado estático (el canvas está oculto)
  // No-lite: si el anchor está disponible → WorldAnchor-style; si no → fixed
  const hasMesa = !isLite && !!canvas?.getMesaObject?.();

  // Estilos del panel de partida
  const panelStyle: CSSProperties = {
    width: "min(92vw, 420px)",
    maxHeight: "calc(100dvh - 56px - 72px)",
    overflowY: "auto",
    background: "rgba(2,6,23,0.88)",
    border: "1px solid rgba(99,102,241,0.25)",
    borderRadius: "1.5rem",
    backdropFilter: "blur(16px)",
    overscrollBehavior: "contain",
    pointerEvents: "auto",
  };

  // Wrapper fijo cuando no hay anchor 3D
  const fixedContainerClass = isLite
    ? "fixed inset-0 z-[var(--z-sheet)] overflow-y-auto overscroll-contain"
    : "fixed inset-x-0 top-14 bottom-[72px] z-[var(--z-sheet)] overflow-y-auto overscroll-contain";

  const innerClass = "max-w-5xl mx-auto px-3 sm:px-6 py-4 pb-8";

  const wrappers = (() => {
    if (game.kind === "cpu") {
      void playerBoards.find((b: { id: number }) => b.id === game.boardId);
      return (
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
          canvasRef={canvasRef}
        />
      );
    }

    if (game.kind === "solo") {
      return (
        <ManualGameWrapper
          roomId={game.roomId}
          axolotitoId={Number(game.axoId)}
          token={token}
          playMode="manual"
          onDone={done}
          canvasRef={canvasRef}
        />
      );
    }

    if (game.kind === "multi") {
      if (game.playMode === "manual") {
        return (
          <ManualGameWrapper
            roomId={game.roomId}
            axolotitoId={Number(game.axoId)}
            token={token}
            playMode="manual"
            onDone={done}
            canvasRef={canvasRef}
          />
        );
      }
      return (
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
          canvasRef={canvasRef}
        />
      );
    }

    // lobby: escena 3D es la UI principal
    if (game.kind === "lobby") {
      return (
        <div className="fixed inset-x-0 top-14 bottom-[72px] z-[var(--z-sheet)] flex items-center justify-center pointer-events-none">
          <p className="text-slate-400 text-sm font-bold animate-pulse">Esperando jugadores…</p>
        </div>
      );
    }

    return null;
  })();

  if (game.kind === "lobby") return wrappers;

  // Renderizar el panel de partida
  if (hasMesa) {
    // Anchor 3D: el div se posiciona vía el hook sobre el mesaGroup
    return (
      <div
        ref={anchorRef}
        style={{ position: "fixed", top: 0, left: 0, willChange: "transform", zIndex: "var(--z-sheet)" as string }}
      >
        <div style={panelStyle}>
          {wrappers}
        </div>
      </div>
    );
  }

  // Fallback: contenedor fijo
  return (
    <div className={fixedContainerClass}>
      {isLite ? (
        // Lite: panel centrado sobre degradado estático
        <div className="min-h-full flex flex-col items-center justify-start py-4 px-3">
          <div style={panelStyle}>
            {wrappers}
          </div>
        </div>
      ) : (
        <div className={innerClass}>
          {wrappers}
        </div>
      )}
    </div>
  );
}
