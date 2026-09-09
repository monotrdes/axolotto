"use client";
import { createContext, useContext, type ReactNode } from "react";
import type { ThreeWorldEngine } from "@/components/world3d/ThreeWorldEngine";

/**
 * Contexto mínimo que expone el motor three.js a los componentes DOM
 * anclados al mundo 3D (WorldAnchor, WorldCards).
 * GameCanvas lo provee vía onReady / useImperativeHandle.
 */
const EngineContext = createContext<ThreeWorldEngine | null>(null);

export function EngineProvider({
  engine,
  children,
}: {
  engine: ThreeWorldEngine | null;
  children: ReactNode;
}) {
  return <EngineContext.Provider value={engine}>{children}</EngineContext.Provider>;
}

/** Hook para leer el motor desde cualquier componente hijo. */
export function useEngine(): ThreeWorldEngine | null {
  return useContext(EngineContext);
}
