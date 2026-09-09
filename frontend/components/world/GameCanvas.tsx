"use client";
import React, { forwardRef, useImperativeHandle, useRef, useEffect } from "react";
import type { AxolotitoData } from "@/types/axolotito";
import type { AmigoData } from "@/services/mapBackendAxolotito";
import type { CaveStatusData, DecoracionesData } from "@/types/santuario";
import type { ThreeWorldEngine } from "@/components/world3d/ThreeWorldEngine";
import type { WorldScene3DHandle } from "@/components/world3d/WorldScene3D";
import type { HotspotAction } from "@/components/world3d/hotspots";
import type * as THREE from "three";

/**
 * Mundo-diorama 3D continuo (F1). Las 3 macrozonas conviven en un solo
 * diorama; la cámara se desplaza entre ellas vía focus("area:*").
 * Sin cortina de papel ni clearScene entre zonas.
 */

export interface GameCanvasHandle {
  setAxolotitos(data: AxolotitoData[]): void;
  setPodio?(data: AxolotitoData[]): void;
  /** F6b: cambia el brillo del Altar de Jade por tier VIP. */
  setVipTier?(tier: string | null): void;
  setAmigos?(amigos: AmigoData[]): void;
  setCaveStatus?(status: CaveStatusData): void;
  setDecoraciones?(data: DecoracionesData): void;
  setLunarPhase?(phase: number): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setStoreItems?(items: any[]): void;
  setShopActive?(stallId: string, active: boolean): void;
  /** Navega a un stallFocus ("area:santuario" | "area:piramide" | "area:tianguis" | stallId). */
  focus(key: string): void;
  focusObject?(obj: THREE.Object3D, zoom: number): void;
  resetFocus(): void;
  engine(): ThreeWorldEngine | null;
  /** Último objeto 3D tocado — para anclar WorldCards al objeto real. */
  lastHit(): THREE.Object3D | null;
  /** F3: actualiza el petate diegético con el inventario del jugador. */
  setInventory?(inv: import("@/components/world3d/MochilaScene3D").MochilaInventory): void;
  openAlbum?(page?: number): void;
  closeAlbum?(): void;
  setAlbumPage?(page: number): void;
  /** F4: Cenote de salas */
  setDraftMode?(on: boolean): void;
  setDraft?(draft: import("@/state/worldState").PlayDraft): void;
  setCenoteAxolotitos?(axos: import("@/types/axolotito").AxolotitoData[]): void;
  setCenoteBoards?(boards: { id: number; name: string; card_ids: number[] }[]): void;
  setCenoteRooms?(lobby: import("@/components/world3d/CenoteScene3D").LobbyRoom[], playerRooms: import("@/components/world3d/CenoteScene3D").LobbyRoom[]): void;
  setLobbyState?(s: import("@/components/world3d/CenoteScene3D").LobbyState | null): void;
  /** F5: mesa object para anclar el DOM de partida. */
  getMesaObject?(): import("three").Object3D | null;
  /** F5: API de partida en 3D. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setTable?(seats: { axoId: number | string; name: string; isBot: boolean; dna?: any; marks?: number }[]): void;
  setMarks?(axoId: number | string, n: number): void;
  reactAt?(axoId: number | string, emoji: string): void;
  setGriton?(cardEmoji: string | null): void;
}

interface GameCanvasProps {
  onReady?: (app: null, scene: null) => void;
  onHotspot?: (action: HotspotAction) => void;
}

const GameCanvas = forwardRef<GameCanvasHandle, GameCanvasProps>(function GameCanvas(
  { onReady, onHotspot },
  ref,
) {
  const host3dRef = useRef<HTMLDivElement>(null);
  const engine3dRef = useRef<ThreeWorldEngine | null>(null);
  const scene3dRef = useRef<WorldScene3DHandle | null>(null);
  const axolotitosRef = useRef<AxolotitoData[]>([]);
  const podioRef = useRef<AxolotitoData[]>([]);
  const amigosRef = useRef<AmigoData[]>([]);
  const caveStatusRef = useRef<CaveStatusData | null>(null);
  const decoracionesRef = useRef<DecoracionesData | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const storeItemsRef = useRef<any[]>([]);
  const onHotspotRef = useRef(onHotspot);
  onHotspotRef.current = onHotspot;

  useImperativeHandle(ref, () => ({
    setAxolotitos(data) {
      axolotitosRef.current = data;
      scene3dRef.current?.setAxolotitos(data);
    },
    setCaveStatus(status) {
      caveStatusRef.current = status;
      scene3dRef.current?.setCaveStatus?.(status);
    },
    setDecoraciones(data) {
      decoracionesRef.current = data;
      scene3dRef.current?.setDecoraciones?.(data);
    },
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    setLunarPhase(_phase: number) {
      // TODO: tinte lunar en escenas 3D
    },
    setPodio(data) {
      podioRef.current = data;
      scene3dRef.current?.setPodio?.(data);
    },
    setVipTier(tier) {
      scene3dRef.current?.setVipTier?.(tier);
    },
    setAmigos(amigos) {
      amigosRef.current = amigos;
      scene3dRef.current?.setAmigos?.(amigos);
    },
    setStoreItems(items) {
      storeItemsRef.current = items;
      scene3dRef.current?.setStoreItems?.(items);
    },
    setShopActive(stallId, active) {
      scene3dRef.current?.setShopActive?.(stallId, active);
    },
    focus(key) {
      engine3dRef.current?.focusStall(key);
      // A2: culling por área — en tier ligera solo mostrar la enfocada y su contigua
      const scene = scene3dRef.current;
      const engine = engine3dRef.current;
      if (!scene || !engine) return;
      const adjacency: Record<string, string[]> = {
        santuario: ["piramide"],
        piramide:  ["santuario", "tianguis"],
        tianguis:  ["piramide"],
      };
      const areaFromKey = (k: string): string | null => {
        if (k.startsWith("area:")) return k.slice(5);
        // Spot → inferir del prefijo o usar null (muestra todas)
        return null;
      };
      const focused = areaFromKey(key);
      if (focused && engine.quality === "ligera") {
        const neighbors = adjacency[focused] ?? [];
        const all = ["santuario", "piramide", "tianguis"] as const;
        for (const a of all) {
          scene.setAreaVisible(a, a === focused || neighbors.includes(a));
        }
      } else {
        // media/alta: mostrar todo
        const all = ["santuario", "piramide", "tianguis"] as const;
        for (const a of all) scene.setAreaVisible(a, true);
      }
    },
    focusObject(obj, zoom) {
      engine3dRef.current?.focusObject(obj, zoom);
    },
    resetFocus() {
      engine3dRef.current?.resetFocus();
    },
    engine() {
      return engine3dRef.current;
    },
    lastHit() {
      return engine3dRef.current?.lastHit ?? null;
    },
    setInventory(inv) {
      scene3dRef.current?.setInventory?.(inv);
    },
    openAlbum(page) {
      scene3dRef.current?.openAlbum?.(page);
    },
    closeAlbum() {
      scene3dRef.current?.closeAlbum?.();
    },
    setAlbumPage(page) {
      scene3dRef.current?.setAlbumPage?.(page);
    },
    setDraftMode(on) { scene3dRef.current?.setDraftMode?.(on); },
    setDraft(draft) { scene3dRef.current?.setDraft?.(draft); },
    setCenoteAxolotitos(axos) { scene3dRef.current?.setCenoteAxolotitos?.(axos); },
    setCenoteBoards(boards) { scene3dRef.current?.setCenoteBoards?.(boards); },
    setCenoteRooms(lobby, playerRooms) { scene3dRef.current?.setCenoteRooms?.(lobby, playerRooms); },
    setLobbyState(s) { scene3dRef.current?.setLobbyState?.(s); },
    getMesaObject() { return scene3dRef.current?.getMesaObject?.() ?? null; },
    setTable(seats) { scene3dRef.current?.setTable?.(seats); },
    setMarks(axoId, n) { scene3dRef.current?.setMarks?.(axoId, n); },
    reactAt(axoId, emoji) { scene3dRef.current?.reactAt?.(axoId, emoji); },
    setGriton(cardEmoji) { scene3dRef.current?.setGriton?.(cardEmoji); },
  }));

  // Legacy contract — page.tsx espera onReady para setCanvasReady(true).
  useEffect(() => {
    onReady?.(null, null);
  }, [onReady]);

  // Montaje del motor 3D (única vez).
  useEffect(() => {
    if (!host3dRef.current) return;
    let cancelled = false;

    (async () => {
      const { ThreeWorldEngine } = await import("@/components/world3d/ThreeWorldEngine");
      if (cancelled || !host3dRef.current) return;

      const engine = ThreeWorldEngine.create(host3dRef.current);
      engine3dRef.current = engine;

      engine.onHotspot = (action) => {
        // Trajinera (amigo sin op) → menú radial in-world en Santuario
        if (action.kind === "friend" && !action.op) {
          scene3dRef.current?.toggleActionBubbles?.(action.friendId);
          return;
        }
        onHotspotRef.current?.(action);
      };

      const { buildWorldScene3D } = await import("@/components/world3d/WorldScene3D");
      if (cancelled) return;

      const scene = await buildWorldScene3D({
        axolotitos: axolotitosRef.current,
        amigos: amigosRef.current,
        caveStatus: caveStatusRef.current,
        decoraciones: decoracionesRef.current,
        podio: podioRef.current,
        storeItems: storeItemsRef.current,
        qualityTier: engine.quality,
      });

      if (cancelled) { scene.dispose(); return; }

      scene3dRef.current = scene;
      // F2: pasar el motor al Santuario para burbujas nativas
      scene.attachEngine?.(engine);
      engine.setScene(scene);
    })().catch((err) => {
      console.error("GameCanvas: error inicializando el motor 3D", err);
    });

    return () => {
      cancelled = true;
      scene3dRef.current = null;
      engine3dRef.current?.destroy();
      engine3dRef.current = null;
    };
  }, []);

  return (
    <div ref={host3dRef} className="fixed inset-0 z-0" aria-hidden>
      {/* Viñeta del diorama */}
      <div
        className="pointer-events-none absolute inset-0 z-10"
        style={{
          background:
            "radial-gradient(ellipse 105% 88% at 50% 42%, transparent 58%, rgba(16, 8, 36, 0.55) 100%)",
        }}
      />

      <style>{`
        @keyframes sway {
          0% { transform: rotate(-3deg); }
          100% { transform: rotate(3deg); }
        }
      `}</style>

      {/* Guirnalda de Papel Picado */}
      <div className="absolute top-0 left-0 right-0 z-20 pointer-events-none flex justify-center gap-0.5 overflow-hidden h-20 px-2 select-none">
        {Array.from({ length: 24 }).map((_, i) => {
          const colors = ["#e04a7a", "#2fb8b0", "#e8893a", "#f2c23e", "#f08aac", "#6cc06a"];
          const color = colors[i % colors.length];
          const delay = (i * 0.12).toFixed(2);
          return (
            <svg
              key={i}
              width="54"
              height="68"
              viewBox="0 0 60 76"
              className="flex-shrink-0 drop-shadow-sm"
              style={{
                fill: color,
                transformOrigin: "top center",
                animation: "sway 2.5s ease-in-out infinite alternate",
                animationDelay: `${delay}s`,
              }}
            >
              <path
                d="M 0 8 H 60 V 68 L 50 58 L 40 68 L 30 58 L 20 68 L 10 58 L 0 68 Z M 30 20 L 42 32 L 30 44 L 18 32 Z M 15 16 L 19 20 L 15 24 L 11 20 Z M 45 16 L 49 20 L 45 24 L 41 20 Z M 15 42 L 19 46 L 15 50 L 11 46 Z M 45 42 L 49 46 L 45 50 L 41 46 Z"
                fillRule="evenodd"
              />
            </svg>
          );
        })}
      </div>
    </div>
  );
});

export { GameCanvas };
export default GameCanvas;
