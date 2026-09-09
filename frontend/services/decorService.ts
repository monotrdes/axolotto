/**
 * decorService.ts — F6a Santuario diegético.
 * Extraído de DecorSlotPanel.tsx (líneas 103-167).
 */
import axios from "axios";
import { API_BASE } from "@/lib/api";

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export interface DecorInventoryItem {
  item_id: number;
  name: string;
  description?: string;
  cave_subcategory?: string;
}

export interface CatalogItem {
  id: number;
  name: string;
  price_gal?: number;
  item_type?: string;
  item_metadata?: { cave_subcategory?: string };
}

/** Decoraciones actualmente colocadas: { decorations: Record<slotId, itemId|null> } */
export async function fetchDecoraciones(token: string) {
  const res = await axios.get(`${API_BASE}/cave/decorations`, { headers: auth(token) });
  return res.data as { decorations: Record<string, number | null> };
}

/** Inventario de ítems de decoración del jugador, agrupados por categoría. */
export async function fetchDecorInventory(token: string, subcategory: string): Promise<DecorInventoryItem[]> {
  const res = await axios.get(`${API_BASE}/cave/decorations/inventory`, { headers: auth(token) });
  return (res.data?.items_by_category?.[subcategory] ?? []) as DecorInventoryItem[];
}

/** Catálogo de la tienda filtrado por tipo CAVE_ITEM y subcategoría. */
export async function fetchDecorCatalog(subcategory: string): Promise<CatalogItem[]> {
  const res = await axios.get(`${API_BASE}/shop/items`);
  const all = Array.isArray(res.data) ? res.data : [];
  return all.filter(
    (i: CatalogItem) =>
      i.item_type?.toUpperCase() === "CAVE_ITEM" &&
      i.item_metadata?.cave_subcategory === subcategory,
  );
}

/** Actualiza las decoraciones colocadas en la cueva. */
export async function updateDecoraciones(
  token: string,
  decorations: Record<string, number | null>,
) {
  const res = await axios.post(
    `${API_BASE}/cave/decorations/update`,
    { decorations },
    { headers: auth(token) },
  );
  return res.data;
}

/** Compra un ítem de decoración con FRJ. */
export async function buyDecorItem(token: string, userId: string, itemId: number) {
  await axios.post(
    `${API_BASE}/shop/buy`,
    { user_id: userId, item_id: itemId, payment_currency: "frijolito" },
    { headers: auth(token) },
  );
}
