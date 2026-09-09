"use client";
import { createContext, useContext, type ReactNode } from "react";

/** Sesión autenticada con datos cargados: reemplaza el prop drilling de token/datosBanco. */
export interface Session {
  userId: string;
  token: string;
  /** Payload de /auth/sync → wallet (saldos, vip_tier, axolotitos…). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  balances: any;
  refreshBalances: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ value, children }: { value: Session; children: ReactNode }) {
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession fuera de SessionProvider");
  return s;
}
