"use client";

import {
  createClient,
  type Session,
  type SupabaseClient,
} from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

type CampaignAuth = {
  ready: boolean;
  authenticated: boolean;
  configured: boolean;
  userId: string | null;
  client: SupabaseClient | null;
  error: string | null;
  localAccess: boolean;
  loginLocal: () => void;
  betaGuest: boolean;
  joinBeta: (code: string, email: string, newsOptIn: boolean) => Promise<void>;
  protectBeta: (email: string) => Promise<void>;
  getAccessToken: () => Promise<string | null>;
  logout: () => Promise<void>;
};
const Context = createContext<CampaignAuth | null>(null);
let instance: SupabaseClient | null = null;
function clientForBrowser() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  if (!instance)
    instance = createClient(url, key, {
      auth: {
        flowType: "pkce",
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  return instance;
}

export function CampaignAuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [client] = useState(clientForBrowser);
  const [session, setSession] = useState<Session | null>(null);
  // The server cannot read localStorage. Keep the first server/client render
  // identical, then restore the local development identity after hydration.
  const [ready, setReady] = useState(!client);
  const [error, setError] = useState<string | null>(null);
  const localAccess = process.env.NEXT_PUBLIC_CAMPAIGN_DEV_AUTH === "true";
  const [localUser, setLocalUser] = useState<string | null>(null);
  const [guest, setGuest] = useState<{ access_token: string; account_id: string } | null>(null);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("axolotto-beta-account") ?? "null");
      if (saved?.access_token?.startsWith("axo_beta_") && typeof saved.account_id === "string") setGuest(saved);
    } catch { /* An invalid local session is ignored. */ }
  }, []);
  const joinBeta = useCallback(async (code: string, email: string, newsOptIn: boolean) => {
    const response = await fetch("/api/v1/campaign-auth/beta-join", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, email, news_opt_in: newsOptIn }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "No se pudo usar esta invitación.");
    localStorage.setItem("axolotto-beta-account", JSON.stringify(data));
    history.replaceState(null, "", location.pathname + location.search);
    setGuest(data);
  }, []);
  useEffect(() => {
    if (!client) {
      if (!localAccess) return;
      const frame = window.requestAnimationFrame(() => {
        if (localStorage.getItem("axolotto-local-account") === "local:campaign-player")
          setLocalUser("local:campaign-player");
      });
      return () => window.cancelAnimationFrame(frame);
    }
    let alive = true;
    client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!alive) return;
        setSession(data.session);
        setError(error?.message ?? null);
        setReady(true);
      })
      .catch(() => {
        if (alive) {
          setError("No se pudo recuperar tu sesión. Intenta entrar otra vez.");
          setReady(true);
        }
      });
    const { data } = client.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setReady(true);
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, [client, localAccess]);
  const protectBeta = useCallback(async (email: string) => {
    if (!client || !guest) throw new Error("Abre la partida de beta en este navegador.");
    localStorage.setItem("axolotto-beta-protection", email.toLowerCase());
    const { error } = await client.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true, emailRedirectTo: location.origin + "/play/campaign" },
    });
    if (error) {
      localStorage.removeItem("axolotto-beta-protection");
      throw error;
    }
  }, [client, guest]);
  useEffect(() => {
    if (!guest || !session?.access_token) return;
    const pending = localStorage.getItem("axolotto-beta-protection");
    if (!pending || pending !== session.user.email?.toLowerCase()) return;
    let alive = true;
    void fetch("/api/v1/campaign-auth/protect-beta", {
      method: "POST",
      headers: { Authorization: `Bearer ${guest.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ supabase_token: session.access_token }),
    }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "No se pudo proteger tu progreso.");
      if (!alive) return;
      localStorage.removeItem("axolotto-beta-protection");
      localStorage.removeItem("axolotto-beta-account");
      setGuest(null);
      setError(null);
    }).catch(cause => { if (alive) setError(cause.message); });
    return () => { alive = false; };
  }, [guest, session]);
  const getAccessToken = useCallback(async () => {
    if (guest) return guest.access_token;
    if (!client) return null;
    const { data, error } = await client.auth.getSession();
    if (error) return null;
    return data.session?.access_token ?? null;
  }, [client, guest]);
  const loginLocal = useCallback(() => {
    if (!localAccess) return;
    const id = "local:campaign-player";
    localStorage.setItem("axolotto-local-account", id);
    setLocalUser(id);
  }, [localAccess]);
  const logout = useCallback(async () => {
    if (client && session) {
      const { error } = await client.auth.signOut();
      if (error) throw error;
    }
    localStorage.removeItem("axolotto-local-account");
    localStorage.removeItem("axolotto-beta-account");
    localStorage.removeItem("axolotto-beta-protection");
    setGuest(null);
    setLocalUser(null);
    setSession(null);
  }, [client, session]);
  const value = useMemo(
    () => ({
      ready,
      authenticated: !!session || !!localUser || !!guest,
      configured: !!client || localAccess,
      userId: guest?.account_id ?? session?.user.id ?? localUser,
      betaGuest: Boolean(guest),
      joinBeta,
      protectBeta,
      client,
      error,
      localAccess,
      loginLocal,
      getAccessToken,
      logout,
    }),
    [
      ready,
      session,
      localUser,
      guest,
      joinBeta,
      protectBeta,
      client,
      error,
      localAccess,
      loginLocal,
      getAccessToken,
      logout,
    ],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useCampaignAuth() {
  const context = useContext(Context);
  if (!context) throw new Error("CampaignAuthProvider is required");
  return context;
}
