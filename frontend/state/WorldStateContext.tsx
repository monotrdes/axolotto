"use client";
import { createContext, useContext, useEffect, useMemo, useReducer, type Dispatch, type ReactNode } from "react";
import { initialWorldState, worldReducer, type WorldAction, type WorldState } from "./worldState";

interface WorldCtx { state: WorldState; dispatch: Dispatch<WorldAction> }

const WorldStateContext = createContext<WorldCtx | null>(null);

export function WorldStateProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(worldReducer, initialWorldState);

  // El aviso de bloqueo se apaga solo a los 3 s.
  useEffect(() => {
    if (!state.blocked) return;
    const t = setTimeout(() => dispatch({ type: "BLOCKED", value: false }), 3000);
    return () => clearTimeout(t);
  }, [state.blocked]);

  const value = useMemo(() => ({ state, dispatch }), [state]);
  return <WorldStateContext.Provider value={value}>{children}</WorldStateContext.Provider>;
}

export function useWorld(): WorldCtx {
  const ctx = useContext(WorldStateContext);
  if (!ctx) throw new Error("useWorld fuera de WorldStateProvider");
  return ctx;
}
