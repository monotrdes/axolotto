"use client";
import { useEffect, useState } from "react";
import axios from "axios";
import { API_BASE } from "@/lib/api";
import { useTabVisibility } from "@/hooks/useTabVisibility";

export interface ActiveGameInfo {
  active: boolean;
  room_id?: number;
  play_mode?: "auto" | "manual";
  axolotito_id?: number;
}

/** Poll único de /multiplayer/active-check (10 s, pausado con la pestaña oculta). */
export function useActiveGame(token: string | null, enabled: boolean): ActiveGameInfo | null {
  const [info, setInfo] = useState<ActiveGameInfo | null>(null);
  const visible = useTabVisibility();

  useEffect(() => {
    if (!token || !enabled || !visible) return;
    let cancelled = false;
    const check = async () => {
      try {
        const res = await axios.get(`${API_BASE}/multiplayer/active-check`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!cancelled) setInfo(res.data);
      } catch (err) {
        console.error("active-check:", err);
      }
    };
    void check();
    const id = setInterval(check, 10_000);
    return () => { cancelled = true; clearInterval(id); };
  }, [token, enabled, visible]);

  return token && enabled ? info : null;
}
