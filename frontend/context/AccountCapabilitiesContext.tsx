"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { usePrivy } from "@privy-io/react-auth";
import {
  SAFE_ACCOUNT_CAPABILITIES,
  normalizeAccountCapabilities,
  type AccountCapabilities,
} from "@/lib/accountCapabilities";

interface AccountCapabilitiesContextValue {
  capabilities: AccountCapabilities;
  hydrated: boolean;
  hydrate: (subject: string, value: unknown) => void;
  restrictToPlay: (subject: string) => void;
  reset: (subject?: string) => void;
}

const AccountCapabilitiesContext = createContext<AccountCapabilitiesContextValue | null>(null);

export function AccountCapabilitiesProvider({ children }: { children: ReactNode }) {
  const { user } = usePrivy();
  const currentSubject = user?.id ?? null;

  // A subject change remounts the complete guarded subtree. This makes every
  // grant and every stale async callback from the prior Privy session inert.
  return (
    <AccountCapabilitiesSessionProvider
      key={currentSubject ?? "anonymous"}
      subject={currentSubject}
    >
      {children}
    </AccountCapabilitiesSessionProvider>
  );
}

function AccountCapabilitiesSessionProvider({
  children,
  subject,
}: {
  children: ReactNode;
  subject: string | null;
}) {
  const [capabilities, setCapabilities] = useState<AccountCapabilities>(SAFE_ACCOUNT_CAPABILITIES);
  const [hydrated, setHydrated] = useState(false);

  const hydrate = useCallback((responseSubject: string, value: unknown) => {
    if (responseSubject === "" || responseSubject !== subject) return;
    // Replace the complete object so a partial response revokes old grants.
    setCapabilities(normalizeAccountCapabilities(value));
    setHydrated(true);
  }, [subject]);

  const reset = useCallback((responseSubject?: string) => {
    if (responseSubject !== undefined && responseSubject !== subject) return;
    setCapabilities(SAFE_ACCOUNT_CAPABILITIES);
    setHydrated(false);
  }, [subject]);

  const restrictToPlay = useCallback((responseSubject: string) => {
    if (responseSubject !== subject) return;
    // A secondary refresh failure revokes every economic grant while keeping
    // the last server-confirmed play grant. The primary sync will retry.
    setCapabilities((previous) => ({
      ...SAFE_ACCOUNT_CAPABILITIES,
      can_play: previous.can_play,
    }));
    setHydrated(true);
  }, [subject]);

  const contextValue = useMemo(
    () => ({ capabilities, hydrated, hydrate, restrictToPlay, reset }),
    [capabilities, hydrate, hydrated, reset, restrictToPlay],
  );

  return (
    <AccountCapabilitiesContext.Provider value={contextValue}>
      {children}
    </AccountCapabilitiesContext.Provider>
  );
}

export function useAccountCapabilities(): AccountCapabilitiesContextValue {
  const context = useContext(AccountCapabilitiesContext);
  if (!context) {
    throw new Error("useAccountCapabilities requires AccountCapabilitiesProvider");
  }
  return context;
}
