import type { Dispatch } from "react";
import type { GameCanvasHandle } from "@/components/world/GameCanvas";
import type { AmigoData } from "@/services/mapBackendAxolotito";
import type { WorldAction, WorldState } from "@/state/worldState";
import type { HotspotAction } from "@/components/world3d/hotspots";
import type { WorldCardsCtx } from "./hotspotRouterTypes";
import type { Tier as GashaponTier } from "@/components/gashapon/tierConfig";
import { routeTianguis } from "./routes/tianguis";
import { routeSantuario } from "./routes/santuario";
import { routePiramide } from "./routes/piramide";
import { routeCenote } from "./routes/cenote";
import { routeMochila } from "./routes/mochila";

export type { WorldCardsCtx };

export interface RouterCtx {
  state: WorldState;
  dispatch: Dispatch<WorldAction>;
  toast: { ok: (m: string) => void; error: (m: string) => void; info: (m: string) => void };
  canvas: GameCanvasHandle | null;
  token: string;
  userId: string;
  amigos: AmigoData[];
  abrirHosting: (inviteNickname: string | null) => void;
  shopEnabled: boolean;
  worldCards: WorldCardsCtx;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  storeItems: any[];
  refreshBalances: () => Promise<void>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  startUnboxing?: (cards: any[], pack: any, tx: string) => void;
  /** F8: revelado 3D de sobres (reemplaza startUnboxing + UnboxingModal). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  playUnboxing?: (cards: any[], pack: any, opts: { ownedNums?: Set<number> }) => void;
  /** F8: revelado 3D de cápsulas (reemplaza startGashapon + GashaponRevealHost). */
  playCapsule?: (results: GashaponRollResult[], machineObj: import("three").Object3D | null, tier: GashaponTier) => void;
  /** F3: refetch del inventario del petate y push al motor. */
  refreshInventory?: () => Promise<void>;
  /** F4: capabilities.gameplay.paid_entries para deshabilitar modos de pago */
  paidEntriesEnabled?: boolean;
  /** F6a: aplica tier de calidad en vivo en el motor 3D */
  applyQuality?: (tier: import("@/components/world3d/qualityTier").QualityTier) => void;
  /** F6a: callback para resetear tutorial (solo dev) */
  onResetTutorial?: () => void;
  /** F6a: callback de logout */
  logout?: () => void;
  /** F6b: inicia la secuencia de revelado del Gashapon (legacy — F8 usa playCapsule) */
  startGashapon?: (result: GashaponRollResult[], tier: GashaponTier) => void;
}

/** Resultado de un roll de Gashapon (tipo compartido con GashaponRevealHost). */
export interface GashaponRollResult {
  type?: string; name?: string; amount?: number;
  rarity?: string; description?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  item_metadata?: Record<string, any>;
  guaranteed?: boolean;
  is_legendary?: boolean; legendary_type?: string;
}

/**
 * Único punto donde un HotspotAction del diorama se convierte en estado/API.
 * Switch exhaustivo por action.kind.
 */
export function routeHotspot(action: HotspotAction, ctx: RouterCtx): void {
  const { state, dispatch, canvas, worldCards } = ctx; // toast used via ctx in route delegates

  if (state.game) {
    dispatch({ type: "BLOCKED", value: true });
    return;
  }

  switch (action.kind) {
    case "empty":
      canvas?.closeAlbum?.();
      return;

    case "area":
      canvas?.focus("area:" + action.area);
      worldCards.close();
      return;

    case "spot":
      canvas?.focus(action.id);
      return;

    default: {
      // Delegate to area-specific route modules (F7 split)
      if (routeTianguis(action, ctx)) return;
      if (routeSantuario(action, ctx)) return;
      if (routePiramide(action, ctx)) return;
      if (routeCenote(action, ctx)) return;
      if (routeMochila(action, ctx)) return;
    }
  }
}


/** Navegación legacy que emiten paneles viejos vía cambiarTab(tab: string).
 * F6b: rankings/gashapon redirigen al spot 3D diegético en la Pirámide. */
export function routeLegacyTab(tab: string, dispatch: Dispatch<WorldAction>): void {
  switch (tab) {
    // F3: mochila/cartas/tablas/inventario → petate diegético en el Santuario
    case "inventario": case "mochila": case "cartas": case "tablas":
      dispatch({ type: "FOCUS", focus: { kind: "spot", area: "santuario", id: "mochila" } });
      return;
    // F6a: santuario/criadero → área 3D diegética
    case "criadero": case "axolotitos": case "santuario":
      dispatch({ type: "FOCUS", focus: { kind: "area", area: "santuario" } }); return;
    // F6a: amigos → canasta 3D en el Santuario
    case "amigos":
      dispatch({ type: "FOCUS", focus: { kind: "spot", area: "santuario", id: "basket" } }); return;
    // F6a: gana → spot mochila/staking tarro
    case "gana":
      dispatch({ type: "FOCUS", focus: { kind: "spot", area: "santuario", id: "mochila" } }); return;
    case "banco": dispatch({ type: "OPEN_SHEET", sheet: { kind: "mp-checkout" } }); return;
    // tienda redirige ahora al tianguis 3D
    case "tienda":
      dispatch({ type: "FOCUS", focus: { kind: "area", area: "tianguis" } });
      return;
    // jugar → flujo diegético del Cenote
    case "jugar":
      dispatch({ type: "FOCUS", focus: { kind: "spot", area: "piramide", id: "cenote" } });
      return;
    // F6b: rankings/gashapon/vip → spots diegéticos en la Pirámide
    case "rankings":
      dispatch({ type: "FOCUS", focus: { kind: "spot", area: "piramide", id: "podio" } }); return;
    case "gashapon":
      dispatch({ type: "FOCUS", focus: { kind: "spot", area: "piramide", id: "gashapon" } }); return;
    case "vip":
      dispatch({ type: "FOCUS", focus: { kind: "spot", area: "piramide", id: "vip-altar" } }); return;
    default:
      console.warn("routeLegacyTab: destino desconocido", tab);
  }
}
