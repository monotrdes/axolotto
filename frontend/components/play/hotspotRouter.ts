import axios from "axios";
import type { Dispatch } from "react";
import { API_BASE } from "@/lib/api";
import type { GameCanvasHandle } from "@/components/world/GameCanvas";
import type { AmigoData } from "@/services/mapBackendAxolotito";
import type { LegacyPayload, LegacyTab, WorldAction, WorldState } from "@/state/worldState";
import type { HotspotAction } from "@/components/world3d/hotspots";

export interface RouterCtx {
  state: WorldState;
  dispatch: Dispatch<WorldAction>;
  toast: { ok: (m: string) => void; error: (m: string) => void; info: (m: string) => void };
  canvas: GameCanvasHandle | null;
  token: string;
  amigos: AmigoData[];
  abrirHosting: (inviteNickname: string | null) => void;
  shopEnabled: boolean;
}

/**
 * Único punto donde un HotspotAction del diorama se convierte en estado/API.
 * Switch exhaustivo por action.kind.
 */
export function routeHotspot(action: HotspotAction, ctx: RouterCtx): void {
  const { state, dispatch, toast, canvas } = ctx;
  const legacy = (tab: LegacyTab, payload?: LegacyPayload) =>
    dispatch({ type: "OPEN_SHEET", sheet: { kind: "legacy", tab, payload } });

  if (state.game) {
    dispatch({ type: "BLOCKED", value: true });
    return;
  }

  switch (action.kind) {
    case "empty":
      return;

    case "area":
      canvas?.focus("area:" + action.area);
      return;

    case "spot":
      canvas?.focus(action.id);
      return;

    case "stall": {
      if (action.id !== "booster") canvas?.setShopActive?.("booster", false);
      if (action.id !== "adopcion") canvas?.setShopActive?.("adopcion", false);

      switch (action.id) {
        case "fountain":
          canvas?.focus("fountain");
          dispatch({ type: "OPEN_SHEET", sheet: { kind: "mp-checkout" } });
          return;
        case "booster":
          if (!ctx.shopEnabled) { toast.info("Las recompensas aleatorias compradas están deshabilitadas."); return; }
          canvas?.focus("booster");
          canvas?.setShopActive?.("booster", true);
          return;
        case "adopcion":
          if (!ctx.shopEnabled) { toast.info("La tienda de artículos de precio fijo está deshabilitada."); return; }
          canvas?.focus("adopcion");
          canvas?.setShopActive?.("adopcion", true);
          return;
        case "forja":
        case "reciclon":
          canvas?.focus("forja");
          legacy("tienda", { storeSection: "reciclon" });
          return;
        case "p2p":
          canvas?.focus("p2p");
          legacy("tienda", { storeSection: "market" });
          return;
        default: {
          // exhaustive check: all stall ids handled above
          return;
        }
      }
    }

    case "buy-booster":
      legacy("tienda", { storeSection: "official", storeDrawer: "sobres" });
      return;

    case "buy-egg":
      legacy("tienda", { storeSection: "official", storeDrawer: "webitos" });
      return;

    case "nest": {
      if (action.state === "locked") {
        toast.info("Tienes un webito esperando nido — expande tu cenote ⛏️");
        legacy("santuario");
        return;
      }
      const slot: LegacyPayload["slot"] =
        action.state === "empty" ? { type: "empty" }
        : action.state === "egg" && action.id != null ? { type: "egg", id: action.id }
        : action.state === "axo" && action.id != null ? { type: "axo", id: action.id }
        : null;
      legacy("santuario", { slot });
      return;
    }

    case "decor":
      dispatch({ type: "OPEN_SHEET", sheet: { kind: "decor", slotId: action.slotId } });
      return;

    case "mesa":
      ctx.abrirHosting(null);
      return;

    case "friend": {
      const { friendId, op } = action;
      if (!friendId) return;
      if (op === "like") {
        axios
          .post(`${API_BASE}/social/like/${friendId}`, null, { headers: { Authorization: `Bearer ${ctx.token}` } })
          .then((res) => toast.ok((res.data as { message?: string })?.message || "Like enviado"))
          .catch((e: { response?: { data?: { detail?: string } } }) =>
            toast.error(e.response?.data?.detail || "Error al dar like"));
        return;
      }
      if (op === "visit") { legacy("amigos", { visitFriendId: friendId }); return; }
      const amigo = ctx.amigos.find((a) => a.id === friendId);
      ctx.abrirHosting(amigo?.nickname ?? null);
      return;
    }

    case "basket":
      legacy("amigos");
      return;

    case "podium":
      legacy("rankings");
      return;

    case "gashapon":
      legacy("gashapon");
      return;

    case "salas":
      legacy("jugar");
      return;

    case "bubble-close":
      return;

    default: {
      const _exhaustive: never = action;
      void _exhaustive;
    }
  }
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
      open(tab as LegacyTab); return;
    default:
      console.warn("routeLegacyTab: destino desconocido", tab);
  }
}
