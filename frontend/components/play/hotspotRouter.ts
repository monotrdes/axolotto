import axios from "axios";
import type { Dispatch } from "react";
import { API_BASE } from "@/lib/api";
import type { GameCanvasHandle } from "@/components/world/GameCanvas";
import type { AmigoData } from "@/services/mapBackendAxolotito";
import type { LegacyPayload, LegacyTab, WorldAction, WorldState } from "@/state/worldState";

export interface RouterCtx {
  state: WorldState;
  dispatch: Dispatch<WorldAction>;
  toast: { ok: (m: string) => void; error: (m: string) => void; info: (m: string) => void };
  canvas: GameCanvasHandle | null;
  token: string;
  amigos: AmigoData[];
  abrirHosting: (inviteNickname: string | null) => void;
  /** commerce.fixed_item_shop && commerce.purchased_random_rewards */
  shopEnabled: boolean;
}

/**
 * Único punto donde un hotspot del diorama se convierte en estado/API.
 * ponytail: F0 sigue recibiendo el stallId string de las escenas; en F1 pasa
 * a HotspotAction tipado y este switch se reescribe sobre `action.kind`.
 */
export function routeStall(stallType: string, ctx: RouterCtx): void {
  const { state, dispatch, toast, canvas } = ctx;
  const legacy = (tab: LegacyTab, payload?: LegacyPayload) =>
    dispatch({ type: "OPEN_SHEET", sheet: { kind: "legacy", tab, payload } });

  if (state.game) {
    dispatch({ type: "BLOCKED", value: true });
    return;
  }

  if (stallType.startsWith("decor:")) {
    dispatch({ type: "OPEN_SHEET", sheet: { kind: "decor", slotId: stallType.slice("decor:".length) } });
    return;
  }

  if (stallType.startsWith("nido-")) {
    const [kind, id] = stallType.split(":");
    if (kind === "nido-bloqueado") {
      toast.info("Tienes un webito esperando nido — expande tu cenote ⛏️");
      legacy("santuario");
      return;
    }
    const slot: LegacyPayload["slot"] =
      kind === "nido-vacio" ? { type: "empty" }
      : kind === "nido-huevo" && id ? { type: "egg", id: Number(id) }
      : kind === "nido-axo" && id ? { type: "axo", id: Number(id) }
      : null;
    legacy("santuario", { slot });
    return;
  }

  // Cerrar la tienda 3D activa salvo que el tap sea dentro de ella.
  if (stallType !== "booster" && !stallType.startsWith("buy-booster:")) canvas?.setShopActive?.("booster", false);
  if (stallType !== "adopcion" && !stallType.startsWith("buy-egg:")) canvas?.setShopActive?.("adopcion", false);

  if (stallType === "mesa-amigos") { ctx.abrirHosting(null); return; }

  if (stallType.startsWith("amigo-")) {
    const [accion, amigoId] = stallType.split(":");
    if (!amigoId) return;
    if (accion === "amigo-like") {
      axios
        .post(`${API_BASE}/social/like/${amigoId}`, null, { headers: { Authorization: `Bearer ${ctx.token}` } })
        .then((res) => toast.ok(res.data?.message || "❤️ Like enviado"))
        .catch((e) => toast.error(e.response?.data?.detail || "Error al dar like"));
      return;
    }
    if (accion === "amigo-visita") { legacy("amigos", { visitFriendId: amigoId }); return; }
    const amigo = ctx.amigos.find((a) => a.id === amigoId);
    ctx.abrirHosting(amigo?.nickname ?? null);
    return;
  }

  switch (stallType) {
    case "canasta-amigos": legacy("amigos"); return;
    case "podio": legacy("rankings"); return;
    case "gashapon": legacy("gashapon"); return;
    case "salas": legacy("jugar"); return;
    case "fountain":
      canvas?.focusStall?.("fountain");
      dispatch({ type: "OPEN_SHEET", sheet: { kind: "mp-checkout" } });
      return;
    case "booster":
      if (!ctx.shopEnabled) { toast.info("Las recompensas aleatorias compradas están deshabilitadas."); return; }
      canvas?.focusStall?.("booster");
      canvas?.setShopActive?.("booster", true);
      return;
    case "adopcion":
      if (!ctx.shopEnabled) { toast.info("La tienda de artículos de precio fijo está deshabilitada."); return; }
      canvas?.focusStall?.("adopcion");
      canvas?.setShopActive?.("adopcion", true);
      return;
    case "reset-focus":
      return;
  }

  // Sobres y huevos del diorama abren el drawer con odds + hold (nunca compra directa).
  if (stallType.startsWith("buy-booster:")) { legacy("tienda", { storeSection: "official", storeDrawer: "sobres" }); return; }
  if (stallType.startsWith("buy-egg:")) { legacy("tienda", { storeSection: "official", storeDrawer: "webitos" }); return; }

  canvas?.focusStall?.(stallType);
  legacy("tienda", { storeSection: stallType === "forja" ? "reciclon" : stallType === "p2p" ? "market" : "official" });
}

/** Navegación legacy que emiten los paneles viejos vía cambiarTab(tab: string). */
export function routeLegacyTab(tab: string, dispatch: Dispatch<WorldAction>): void {
  const open = (t: LegacyTab, payload?: LegacyPayload) =>
    dispatch({ type: "OPEN_SHEET", sheet: { kind: "legacy", tab: t, payload } });
  switch (tab) {
    case "inventario": case "mochila": open("mochila"); return;
    case "cartas": open("mochila", { mochilaTab: "cartas" }); return;
    case "tablas": open("mochila", { mochilaTab: "tablas" }); return;
    case "criadero": case "axolotitos": case "santuario": open("santuario"); return;
    case "banco": dispatch({ type: "OPEN_SHEET", sheet: { kind: "mp-checkout" } }); return;
    case "tienda": case "jugar": case "rankings": case "amigos": case "gashapon": case "gana":
      open(tab); return;
    default:
      console.warn("routeLegacyTab: destino desconocido", tab);
  }
}
