"use client";
/**
 * F3 — Hook fino para alimentar el petate diegético.
 * Hace los fetches necesarios y devuelve { data, refetch } con la forma
 * que consume canvas.setInventory().
 */
import { useState, useCallback, useRef } from "react";
import type { MochilaInventory } from "@/components/world3d/MochilaScene3D";
import { API_BASE } from "@/lib/api";

function authH(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function fetchJSON(url: string, headers?: HeadersInit) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

export function useMochila(userId: string, token: string | null) {
  const [data, setData] = useState<MochilaInventory | null>(null);
  const fetchingRef = useRef(false);

  const refetch = useCallback(async () => {
    if (!token || !userId || fetchingRef.current) return;
    fetchingRef.current = true;
    try {
      const [invRaw, slotsRaw, boardsRaw] = await Promise.all([
        fetchJSON(`${API_BASE}/auth/inventory/${userId}`, authH(token)),
        fetchJSON(`${API_BASE}/board/slots/status`, authH(token)),
        fetchJSON(`${API_BASE}/board/user/${userId}`, authH(token)),
      ]);

      // Cartas poseídas
      const ownedItems: { id: number; quantity: number; is_first_edition?: boolean; item_type?: string }[] =
        invRaw?.owned_items ?? invRaw?.items ?? [];
      const cardItems = ownedItems.filter(
        (i) => i.item_type?.toLowerCase() === "card" && i.quantity > 0,
      );
      const cards: MochilaInventory["cards"] = cardItems.map((i) => ({
        num: i.id,
        qty: i.quantity,
        firstEdition: i.is_first_edition ?? false,
      }));

      // Sobres sellados
      const packItems = ownedItems.filter(
        (i) => i.item_type?.toLowerCase() === "booster" && i.quantity > 0,
      );
      const packs: MochilaInventory["packs"] = packItems.map((i) => ({
        itemId: (i as { item_id?: number }).item_id ?? i.id, // id de catálogo: lo que pide /shop/booster/open
        name: (i as { name?: string }).name ?? "Sobre",
        count: i.quantity,
      }));

      // Tablas
      const boards: MochilaInventory["boards"] = (boardsRaw ?? []).map(
        (b: {
          id: number;
          name: string;
          card_ids?: number[];
          staking_accumulated?: number;
          is_rented?: boolean;
          market_listed?: boolean;
        }) => ({
          id: b.id,
          name: b.name,
          card_ids: b.card_ids ?? [],
          staking_accumulated: b.staking_accumulated ?? 0,
          is_rented: b.is_rented ?? false,
          market_listed: b.market_listed ?? false,
        }),
      );

      // Staking total
      const staking = boards.reduce(
        (acc, b) => acc + (b.staking_accumulated ?? 0),
        0,
      );

      const slots: MochilaInventory["slots"] = {
        used_slots: slotsRaw?.used_slots ?? boards.length,
        unlocked_slots: slotsRaw?.unlocked_slots ?? 4,
        next_cost_gal: slotsRaw?.next_cost_gal,
      };

      const inv: MochilaInventory = {
        cards,
        totalCards: 54,
        boards,
        slots,
        packs,
        staking,
      };
      setData(inv);
      return inv;
    } catch (e) {
      console.error("[useMochila]", e);
      return null;
    } finally {
      fetchingRef.current = false;
    }
  }, [token, userId]);

  return { data, refetch };
}
