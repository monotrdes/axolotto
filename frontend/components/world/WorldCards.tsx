"use client";
/**
 * WorldCards — contexto que gestiona UNA sola tarjeta (confirm o info) a la vez.
 * Vive en page.tsx. Cierra automáticamente al cambiar focus o al abrir un sheet.
 *
 * Uso:
 *   const { openConfirm, openInfo, close } = useWorldCards();
 *   openConfirm(anchorObject3D, { title, price, odds, onConfirm });
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import * as THREE from "three";
import type { ConfirmCardProps } from "./ConfirmCard";
import type { WorldCardProps } from "./WorldCard";
import { ConfirmCard } from "./ConfirmCard";
import { WorldCard } from "./WorldCard";
import { WorldAnchor } from "./WorldAnchor";
import { useWorld } from "@/state/WorldStateContext";

type CardState =
  | null
  | { kind: "confirm"; anchor: THREE.Object3D | THREE.Vector3; props: ConfirmCardProps }
  | { kind: "info";    anchor: THREE.Object3D | THREE.Vector3; props: WorldCardProps };

export interface WorldCardsCtx {
  openConfirm(anchor: THREE.Object3D | THREE.Vector3, props: Omit<ConfirmCardProps, "onCancel">): void;
  openInfo(anchor: THREE.Object3D | THREE.Vector3, props: Omit<WorldCardProps, "onClose">): void;
  close(): void;
}

const WorldCardsContext = createContext<WorldCardsCtx | null>(null);

export function useWorldCards(): WorldCardsCtx {
  const ctx = useContext(WorldCardsContext);
  if (!ctx) throw new Error("useWorldCards fuera de WorldCardsProvider");
  return ctx;
}

export function WorldCardsProvider({ children }: { children: ReactNode }) {
  const [card, setCard] = useState<CardState>(null);
  const { state } = useWorld();
  const prevFocusRef = useRef(state.focus);

  // Cerrar al cambiar focus o al abrir un sheet
  // Usamos un timeout(0) para diferir el setState fuera del cuerpo del efecto
  useEffect(() => {
    const focusChanged =
      JSON.stringify(state.focus) !== JSON.stringify(prevFocusRef.current);
    prevFocusRef.current = state.focus;
    if (focusChanged || state.sheet !== null) {
      const t = setTimeout(() => setCard(null), 0);
      return () => clearTimeout(t);
    }
  }, [state.focus, state.sheet]);

  const close = useCallback(() => setCard(null), []);

  const openConfirm = useCallback(
    (anchor: THREE.Object3D | THREE.Vector3, props: Omit<ConfirmCardProps, "onCancel">) => {
      setCard({
        kind: "confirm",
        anchor,
        props: { ...props, onCancel: close },
      });
    },
    [close],
  );

  const openInfo = useCallback(
    (anchor: THREE.Object3D | THREE.Vector3, props: Omit<WorldCardProps, "onClose">) => {
      setCard({
        kind: "info",
        anchor,
        props: { ...props, onClose: close },
      });
    },
    [close],
  );

  return (
    <WorldCardsContext.Provider value={{ openConfirm, openInfo, close }}>
      {children}

      {/* Capa de anclajes al mundo */}
      <div
        id="world-anchors"
        className="fixed inset-0 pointer-events-none"
        style={{ zIndex: "var(--z-hud, 30)" }}
      >
        {card && (
          <WorldAnchor target={card.anchor} offsetY={0.5} scaleWithZoom>
            {card.kind === "confirm" ? (
              <ConfirmCard {...card.props} />
            ) : (
              <WorldCard {...card.props} />
            )}
          </WorldAnchor>
        )}
      </div>
    </WorldCardsContext.Provider>
  );
}
