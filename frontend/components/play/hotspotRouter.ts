import axios from "axios";
import type { Dispatch } from "react";
import { API_BASE } from "@/lib/api";
import type { GameCanvasHandle } from "@/components/world/GameCanvas";
import type { AmigoData } from "@/services/mapBackendAxolotito";
import type { WorldAction, WorldState } from "@/state/worldState";
import type { HotspotAction } from "@/components/world3d/hotspots";
import * as storeService from "@/services/storeService";
import type { WorldCardsCtx } from "./hotspotRouterTypes";
import { draftReady, maxBoards } from "@/lib/playRules";
import * as multiplayerService from "@/services/multiplayerService";
import * as santuarioService from "@/services/santuarioService";
import * as decorService from "@/services/decorService";
import * as rewardsService from "@/services/rewardsService";
import { setQualitySetting } from "@/components/world3d/qualityTier";
import * as vipService from "@/services/vipService";
import type { VipTier } from "@/lib/vip";
import { VIP_PRESENTATION } from "@/lib/vip";
import type { Tier as GashaponTier } from "@/components/gashapon/tierConfig";
import { TIER_CONFIG, TRIPLE_COST } from "@/components/gashapon/tierConfig";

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
  const { state, dispatch, toast, canvas, worldCards } = ctx;

  if (state.game) {
    dispatch({ type: "BLOCKED", value: true });
    return;
  }

  switch (action.kind) {
    case "empty":
      // F3: si el álbum estaba abierto, cerrarlo
      canvas?.closeAlbum?.();
      return;

    case "area":
      canvas?.focus("area:" + action.area);
      worldCards.close();
      return;

    case "spot":
      canvas?.focus(action.id);
      return;

    case "stall": {
      if (action.id !== "booster") canvas?.setShopActive?.("booster", false);
      if (action.id !== "adopcion") canvas?.setShopActive?.("adopcion", false);
      worldCards.close();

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
          // F2: reciclón diegético — burbujas por rareza (lanzado desde la escena vía onHotspot)
          // Si llega el stall directamente (sin datos de inventario), redirige al panel legacy como fallback
          canvas?.focus("forja");
          toast.info("Toca una carta repetida en tu álbum para reciclarla o fundirla 🃏");
          return;
        case "forja-yunque":
          canvas?.focus("forja");
          toast.info("Toca una carta repetida en tu álbum para fundirla ⚒");
          return;
        case "p2p":
          canvas?.focus("p2p");
          // F2: P2P diegético gestionado por pack-menu/p2p actions; fallback legacy quitado
          return;
        default:
          return;
      }
    }

    // F2: menú de sobre → mostrar burbujas de compra en la escena
    case "pack-menu": {
      const item = ctx.storeItems.find((i) => i.id === action.itemId);
      if (!item) return;
      const engine = canvas?.engine?.();
      if (!engine) return;
      // Usar el motor para mostrar burbujas sobre el objeto que generó la acción
      // (el objeto está en engine.lastHotspotObject — no expuesto, usamos worldCards como alternativa)
      // La escena ya maneja esto internamente; el router solo abre la ConfirmCard
      return;
    }

    case "buy-booster": {
      const item = ctx.storeItems.find((i) => i.id === action.itemId);
      if (!item) return;
      if (!ctx.shopEnabled) { toast.info("Recompensas aleatorias deshabilitadas."); return; }

      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;

      worldCards.openConfirm(anchor, {
        title: item.name ?? "Sobre",
        lines: [
          item.guarantee_es ? `Garantía: ${item.guarantee_es}` : null,
          item.total_sold != null && item.max_supply != null
            ? `${item.max_supply - item.total_sold} disponibles`
            : null,
        ].filter(Boolean) as string[],
        price: {
          amount: action.currency === "frijolito" ? (item.price_gal ?? 0) : (item.price_axg ?? 0),
          currency: action.currency,
        },
        odds: item.drop_odds ?? [],
        onConfirm: async () => {
          const result = await storeService.buyItem(ctx.userId, action.itemId, action.currency, ctx.token);
          await ctx.refreshBalances();
          const newItems = await storeService.fetchShopItems(ctx.userId);
          canvas?.setStoreItems?.(newItems);
          const inventoryItemId: number | undefined = result?.inventory_item_id;
          if (inventoryItemId) {
            // Mostrar tarjeta de decisión antes de abrir
            const hitAnchor = canvas?.lastHit?.() ?? anchor;
            worldCards.openInfo(hitAnchor, {
              title: "¡Sobre comprado!",
              lines: [`${item.name ?? "Sobre"} en tu mochila`],
              actions: [
                {
                  label: "Abrir ahora",
                  onClick: async () => {
                    worldCards.close();
                    try {
                      const opened = await storeService.openBooster(action.itemId, ctx.token);
                      (ctx.playUnboxing ?? ctx.startUnboxing)?.(opened?.cards ?? [], item, opened?.tx_blockchain ?? "");
                    } catch {
                      toast.error("Error al abrir el sobre");
                    }
                  },
                },
                {
                  label: "Guardar en la mochila",
                  variant: "secondary" as const,
                  onClick: () => { worldCards.close(); },
                },
              ],
            });
          } else {
            toast.ok("Sobre comprado");
            worldCards.close();
          }
        },
      });
      return;
    }

    case "buy-egg": {
      const item = ctx.storeItems.find((i) => i.id === action.itemId);
      if (!item) return;
      if (!ctx.shopEnabled) { toast.info("Tienda de artículos de precio fijo deshabilitada."); return; }

      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      const nidoFull = item.nido_status === "lleno";

      worldCards.openConfirm(anchor, {
        title: item.name ?? "Webito",
        lines: [
          nidoFull ? "Cenote lleno — expande tu cenote para adoptar" : null,
          item.nido_status ? `Nido: ${item.nido_status}` : null,
        ].filter(Boolean) as string[],
        price: {
          amount: action.currency === "frijolito" ? (item.price_gal ?? 0) : (item.price_axg ?? 0),
          currency: action.currency,
        },
        holdMs: nidoFull ? 0 : 1000,
        onConfirm: async () => {
          if (nidoFull) {
            toast.info("Expande tu cenote primero ⛏️");
            return;
          }
          await storeService.buyItem(ctx.userId, action.itemId, action.currency, ctx.token);
          await ctx.refreshBalances();
          const newItems = await storeService.fetchShopItems(ctx.userId);
          canvas?.setStoreItems?.(newItems);
          toast.ok("Webito adoptado");
          worldCards.close();
        },
      });
      return;
    }

    case "odds": {
      const item = ctx.storeItems.find((i) => i.id === action.itemId);
      if (!item) return;
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone() ?? null;
      if (!anchor) return;

      worldCards.openInfo(anchor, {
        title: `Odds: ${item.name ?? "Sobre"}`,
        children: item.drop_odds?.length
          ? undefined
          : undefined,
        lines: (item.drop_odds ?? []).map(
          (r: { label: string; pct: number }) => `${r.label}: ${r.pct.toFixed(1)}%`
        ),
      });
      return;
    }

    case "reciclon": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;

      if (action.op === "recycle") {
        worldCards.openConfirm(anchor, {
          title: `Reciclar: ${action.label}`,
          lines: [`${action.quantity} carta(s) → tickets de reciclón`],
          price: { amount: 0, currency: "frijolito" },
          holdMs: 800,
          onConfirm: async () => {
            await storeService.recycleCards(
              [{ card_id: action.cardId, quantity: action.quantity }],
              ctx.token,
            );
            await ctx.refreshBalances();
            toast.ok("Cartas recicladas");
            worldCards.close();
          },
        });
      } else {
        worldCards.openConfirm(anchor, {
          title: `Canjear tickets → ${action.label}`,
          lines: ["Costo: tus tickets de reciclón"],
          price: { amount: 0, currency: "frijolito" },
          holdMs: 800,
          onConfirm: async () => {
            await storeService.redeemTickets(action.targetCardId, ctx.token);
            await ctx.refreshBalances();
            toast.ok("Tickets canjeados");
            worldCards.close();
          },
        });
      }
      return;
    }

    case "forge": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;

      if (action.op === "melt") {
        worldCards.openConfirm(anchor, {
          title: `Fundir: ${action.label}`,
          lines: ["Requiere 5 copias de la carta"],
          price: { amount: 0, currency: "frijolito" },
          holdMs: 800,
          onConfirm: async () => {
            await storeService.meltCard(action.cardId, action.isFirstEdition, ctx.token);
            await ctx.refreshBalances();
            toast.ok("Carta fundida");
            worldCards.close();
          },
        });
      } else {
        worldCards.openConfirm(anchor, {
          title: `Forjar: ${action.label}`,
          lines: ["Costo: fragmentos + FRJ"],
          price: { amount: 0, currency: "frijolito" },
          holdMs: 800,
          onConfirm: async () => {
            await storeService.forgeCard(action.targetCardId, ctx.token);
            await ctx.refreshBalances();
            toast.ok("Carta forjada");
            worldCards.close();
          },
        });
      }
      return;
    }

    case "p2p": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;

      worldCards.openConfirm(anchor, {
        title: action.op === "buy" ? `Comprar: ${action.label}` : `Cancelar: ${action.label}`,
        lines: [action.op === "buy" ? "Confirma la compra" : "Cancelar este listado"],
        price: { amount: 0, currency: "frijolito" },
        holdMs: 800,
        onConfirm: async () => {
          if (action.op === "buy") {
            await storeService.buyMarketListing(action.listingId, action.listingKind, ctx.token);
          } else {
            await storeService.cancelMarketListing(action.listingId, action.listingKind, ctx.token);
          }
          await ctx.refreshBalances();
          toast.ok(action.op === "buy" ? "Compra exitosa" : "Listado cancelado");
          worldCards.close();
        },
      });
      return;
    }

    case "nest": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();

      if (action.state === "locked") {
        if (!eng || !anchor) {
          toast.info("Tienes un webito esperando nido — expande tu cenote");
          return;
        }
        worldCards.openConfirm(anchor, {
          title: "Expandir cenote",
          lines: ["Costo: AXF + tiempo de expansión"],
          price: { amount: 10, currency: "axoficha" },
          holdMs: 1000,
          onConfirm: async () => {
            try {
              await santuarioService.expandCave(ctx.token);
              await ctx.refreshInventory?.();
              toast.ok("Expansión iniciada");
              worldCards.close();
            } catch { toast.error("Error al expandir"); }
          },
        });
        return;
      }
      if (action.state === "empty") {
        // WorldCard con link al tianguis
        if (!anchor) { toast.info("Adopta un webito en el Tianguis"); return; }
        worldCards.openInfo(anchor, {
          title: "Nido vacío",
          lines: ["Adopta un webito en el Tianguis"],
          actions: [{
            label: "Ir al Tianguis",
            onClick: () => {
              worldCards.close();
              dispatch({ type: "FOCUS", focus: { kind: "spot", area: "tianguis", id: "adopcion" } });
            },
          }],
        });
        return;
      }
      if (action.state === "egg" && action.id != null && eng && anchor) {
        // Burbujas para huevo
        const incId = action.id;
        eng.showBubbles(anchor, [
          { icon: "🐣", label: "Eclosionar", action: { kind: "egg-hatch", incId } as unknown as HotspotAction },
          { icon: "👑", label: "Padrino", action: { kind: "axo-stats", axoId: 0, name: "Padrino", level: 0, energy: 0 } as unknown as HotspotAction },
          { icon: "⚡", label: "Acelerar", action: { kind: "egg-accelerate", incId } as unknown as HotspotAction },
        ], { yOffset: 0.7 });
        return;
      }
      if (action.state === "axo" && action.id != null && eng && anchor) {
        // Burbujas para axolotito en nido
        const axoId = action.id;
        eng.showBubbles(anchor, [
          { icon: "🍖", label: "Alimentar", action: { kind: "axo-feed", axoId } as unknown as HotspotAction },
          { icon: "💤", label: "Dormir", action: { kind: "axo-sleep", axoId } as unknown as HotspotAction },
          { icon: "📚", label: "Estudiar", action: { kind: "axo-study", axoId: Number(axoId) } as unknown as HotspotAction },
          { icon: "ℹ️", label: "Stats", action: { kind: "axo-stats", axoId: Number(axoId), name: "", level: 0, energy: 0 } as unknown as HotspotAction },
        ], { yOffset: 0.7 });
        return;
      }
      return;
    }

    case "decor": {
      // F6a: decoración diegética — cargar inventario bajo demanda y mostrar burbujas
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return;
      void (async () => {
        try {
          const [decorData, invItems] = await Promise.all([
            decorService.fetchDecoraciones(ctx.token),
            decorService.fetchDecorInventory(ctx.token, action.slotId),
          ]);
          const currentDecor = decorData.decorations;
          const bubbles = invItems.slice(0, 4).map((item) => ({
            icon: "✨",
            label: item.name ?? `Ítem ${item.item_id}`,
            action: {
              kind: "decor-set" as const,
              slotId: action.slotId,
              itemId: item.item_id,
              label: item.name ?? "",
              currentDecor,
            } as unknown as HotspotAction,
          }));
          // Añadir "Quitar" si hay algo equipado
          if (currentDecor[action.slotId] != null) {
            bubbles.unshift({
              icon: "🗑",
              label: "Quitar",
              action: {
                kind: "decor-set" as const,
                slotId: action.slotId,
                itemId: null,
                label: "Quitar",
                currentDecor,
              } as unknown as HotspotAction,
            });
          }
          // Añadir "Comprar" si hay slots de burbujas libres
          bubbles.push({
            icon: "🛒",
            label: "Comprar",
            action: { kind: "decor" as const, slotId: `${action.slotId}:buy` } as unknown as HotspotAction,
          });
          eng.showBubbles(anchor, bubbles.slice(0, 4), { yOffset: 0.7 });
        } catch { toast.error("Error al cargar decoraciones"); }
      })();
      return;
    }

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
      if (op === "visit") {
        // F6a: visita diegética — WorldCard con datos del amigo
        const visitAnchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
        void (async () => {
          try {
            await axios.post(`${API_BASE}/social/visit/${friendId}`, null, { headers: { Authorization: `Bearer ${ctx.token}` } });
            const res = await axios.get(`${API_BASE}/social/friends/${friendId}/cave`, { headers: { Authorization: `Bearer ${ctx.token}` } });
            const cave = res.data as { nickname?: string; cave_level?: number; cave_name?: string };
            if (visitAnchor) {
              worldCards.openInfo(visitAnchor, {
                title: cave.nickname ?? friendId,
                lines: [
                  cave.cave_name ? `Cueva: ${cave.cave_name}` : null,
                  cave.cave_level != null ? `Nivel ${cave.cave_level}` : null,
                ].filter(Boolean) as string[],
              });
            }
          } catch { toast.error("Error al visitar amigo"); }
        })();
        return;
      }
      const amigo = ctx.amigos.find((a) => a.id === friendId);
      ctx.abrirHosting(amigo?.nickname ?? null);
      return;
    }

    case "basket": {
      // F6a: canasta — burbujas con solicitudes, búsqueda e invitación
      const bEng = canvas?.engine?.();
      const bAnchor = canvas?.lastHit?.();
      if (!bEng || !bAnchor) return;
      // Cargar solicitudes bajo demanda
      void (async () => {
        try {
          const res = await axios.get(`${API_BASE}/social/friends/pending`, { headers: { Authorization: `Bearer ${ctx.token}` } });
          const requests = Array.isArray(res.data) ? res.data : [];
          const items: { icon: string; label: string; action: HotspotAction }[] = [
            { icon: "🔍", label: "Buscar", action: { kind: "basket-search" } as unknown as HotspotAction },
            { icon: "🔗", label: "Invitar", action: { kind: "basket-invite" } as unknown as HotspotAction },
          ];
          if (requests.length > 0) {
            items.unshift({ icon: "✉️", label: `${requests.length} solicitud(es)`, action: { kind: "basket-search" } as unknown as HotspotAction });
          }
          bEng.showBubbles(bAnchor, items.slice(0, 4), { yOffset: 0.7 });
        } catch {
          bEng.showBubbles(bAnchor, [
            { icon: "🔍", label: "Buscar", action: { kind: "basket-search" } as unknown as HotspotAction },
            { icon: "🔗", label: "Invitar", action: { kind: "basket-invite" } as unknown as HotspotAction },
          ], { yOffset: 0.7 });
        }
      })();
      return;
    }

    // ── F6b: Altar VIP ───────────────────────────────────────────────────────────

    case "vip": {
      if (!ctx.shopEnabled) { toast.info("VIP no disponible en este momento."); return; }
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return;
      void (async () => {
        try {
          const vipStatus = await vipService.fetchVipStatusAPI(ctx.token);
          if (vipStatus?.is_vip) {
            // Ya es VIP — mostrar opciones de gestión
            const autoRenewOn = vipStatus.vip_auto_renew ?? false;
            eng.showBubbles(anchor, [
              { icon: "🎁", label: "Reclamar FRJ", action: { kind: "vip-claim-daily" } as unknown as HotspotAction },
              { icon: "⬆️", label: "Mejorar", action: { kind: "vip-status" } as unknown as HotspotAction },
              { icon: autoRenewOn ? "🔁" : "⏹️", label: autoRenewOn ? "Auto-renueva" : "Auto-renov", action: { kind: "vip-auto-renew", currentlyEnabled: autoRenewOn } as unknown as HotspotAction },
              { icon: "ℹ️", label: "Estado", action: { kind: "vip-status" } as unknown as HotspotAction },
            ], { yOffset: 0.8 });
          } else {
            // No es VIP — mostrar burbujas por tier
            const tiers: VipTier[] = await vipService.fetchVipTiers().catch(() => []);
            const bubbles = tiers.slice(0, 4).map((t) => {
              const pres = VIP_PRESENTATION[t.id];
              return {
                icon: pres?.emoji ?? "💎",
                label: `${pres?.label ?? t.id} · ${t.price_axf} AXF`,
                action: { kind: "vip-upgrade", tierId: t.id, tierName: pres?.label ?? t.id, priceAxf: t.price_axf } as unknown as HotspotAction,
              };
            });
            eng.showBubbles(anchor, bubbles, { yOffset: 0.8 });
          }
        } catch { toast.error("Error al cargar datos VIP"); }
      })();
      return;
    }

    case "vip-claim-daily": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      worldCards.openConfirm(anchor, {
        title: "Reclamar FRJ diario",
        lines: ["Beneficio exclusivo de tu plan VIP"],
        price: { amount: 0, currency: "frijolito" },
        holdMs: 600,
        onConfirm: async () => {
          const res = await vipService.claimDailyFrjAPI(ctx.token);
          if (res.success) {
            await ctx.refreshBalances();
            toast.ok("FRJ VIP reclamados");
            worldCards.close();
          } else {
            toast.error(res.error ?? "Error al reclamar");
          }
        },
      });
      return;
    }

    case "vip-upgrade": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      worldCards.openConfirm(anchor, {
        title: `Obtener VIP ${action.tierName}`,
        lines: [
          "Acceso a beneficios exclusivos",
          "FRJ diarios + cápsulas mensuales",
        ],
        price: { amount: action.priceAxf, currency: "axoficha" },
        holdMs: 1200,
        odds: [],
        onConfirm: async () => {
          const res = await vipService.purchaseVIPAPI(ctx.token, ctx.userId, action.tierId);
          if (res.success) {
            await ctx.refreshBalances();
            toast.ok(`Bienvenido al VIP ${action.tierName}`);
            worldCards.close();
          } else {
            toast.error(res.error ?? "Error en la compra VIP");
          }
        },
      });
      return;
    }

    case "vip-auto-renew": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      const enable = !action.currentlyEnabled;
      worldCards.openConfirm(anchor, {
        title: enable ? "Activar auto-renovación" : "Desactivar auto-renovación",
        lines: [enable ? "Tu plan VIP se renovará automáticamente" : "Deberás renovar manualmente"],
        price: { amount: 0, currency: "frijolito" },
        holdMs: 500,
        onConfirm: async () => {
          const ok = await vipService.toggleAutoRenewAPI(ctx.token, enable);
          if (ok) toast.ok(enable ? "Auto-renovación activada" : "Auto-renovación desactivada");
          else toast.error("Error al cambiar auto-renovación");
          worldCards.close();
        },
      });
      return;
    }

    case "vip-status": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      void (async () => {
        try {
          const vipStatus = await vipService.fetchVipStatusAPI(ctx.token);
          if (!vipStatus?.is_vip) {
            worldCards.openInfo(anchor, { title: "Sin plan VIP", lines: ["Toca el Altar de Jade para adquirir VIP"] });
            return;
          }
          const pres = VIP_PRESENTATION[vipStatus.vip_tier ?? ""] ?? {};
          worldCards.openInfo(anchor, {
            title: `${pres.emoji ?? "💎"} VIP ${pres.label ?? vipStatus.vip_tier}`,
            lines: [
              vipStatus.days_remaining != null ? `${vipStatus.days_remaining} días restantes` : null,
              vipStatus.vip_streak_months != null ? `Racha: ${vipStatus.vip_streak_months} días` : null,
              vipStatus.vip_pending_gal != null ? `FRJ pendientes: ${vipStatus.vip_pending_gal}` : null,
            ].filter(Boolean) as string[],
          });
        } catch { toast.error("Error al cargar estado VIP"); }
      })();
      return;
    }

    // ── F6b: Podio / Rankings diegéticos ─────────────────────────────────────────

    case "podium-rank": {
      // El podio mostrará el ranking del tipo seleccionado en una WorldCard scrollable
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      void (async () => {
        try {
          const endpoint = action.rankType === "wins" ? "boards" : "axolotitos";
          const sortBy = action.rankType === "streak" ? "streak" : action.rankType;
          const res = await axios.get(`${API_BASE}/ranking/${endpoint}?sort_by=${sortBy}&limit=20`);
          const rows: { name?: string; level?: number; wins?: number; streak_days?: number; nickname?: string }[] = Array.isArray(res.data) ? res.data : [];
          const label = action.rankType === "level" ? "Nv" : action.rankType === "wins" ? "Ganancias" : "Racha";
          worldCards.openInfo(anchor, {
            title: `🏆 Ranking ${label}`,
            lines: rows.slice(3, 20).map((r, i) => {
              const name = r.nickname ?? r.name ?? "Jugador";
              const val = action.rankType === "level" ? r.level : action.rankType === "wins" ? r.wins : r.streak_days;
              return `${i + 4}. ${name} · ${val ?? "—"}`;
            }),
          });
        } catch { toast.error("Error al cargar ranking"); }
      })();
      return;
    }

    case "podium": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return;
      eng.showBubbles(anchor, [
        { icon: "🏆", label: "Nivel", action: { kind: "podium-rank", rankType: "level" } as unknown as HotspotAction },
        { icon: "🧩", label: "Tablas", action: { kind: "podium-rank", rankType: "wins" } as unknown as HotspotAction },
        { icon: "🔥", label: "Racha", action: { kind: "podium-rank", rankType: "streak" } as unknown as HotspotAction },
      ], { yOffset: 0.7 });
      return;
    }

    // ── F6b: Gashapon diegético ───────────────────────────────────────────────────

    case "gashapon": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return;
      const cfg = TIER_CONFIG[action.tier];
      eng.showBubbles(anchor, [
        { icon: "🎰", label: `Tirar ${cfg.cost} FRJ`, action: { kind: "gashapon-roll", tier: action.tier } as unknown as HotspotAction },
        { icon: "🎲", label: `Triple ${TRIPLE_COST} FRJ`, action: { kind: "gashapon-triple", tier: action.tier } as unknown as HotspotAction },
        { icon: "📊", label: "Odds / Pity", action: { kind: "gashapon-odds", tier: action.tier } as unknown as HotspotAction },
      ], { yOffset: 0.7 });
      return;
    }

    case "gashapon-roll": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      const cfg = TIER_CONFIG[action.tier];
      worldCards.openConfirm(anchor, {
        title: `🎰 Máquina ${cfg.label}`,
        lines: cfg.probs.map((p) => `${p.label}: ${p.pct}`),
        price: { amount: cfg.cost, currency: "frijolito" },
        odds: cfg.probs.map((p) => ({ label: p.label, pct: parseFloat(p.pct) })),
        holdMs: 1000,
        onConfirm: async () => {
          try {
            const res = await axios.post(
              `${API_BASE}/shop/capsule/roll`,
              { user_id: ctx.userId, tier: action.tier },
              { headers: { Authorization: `Bearer ${ctx.token}` } },
            );
            await ctx.refreshBalances();
            const result: GashaponRollResult = {
              ...res.data.item,
              is_legendary: res.data.is_legendary ?? false,
              legendary_type: res.data.legendary_type ?? null,
            };
            worldCards.close();
            if (ctx.playCapsule) ctx.playCapsule([result], canvas?.lastHit?.() ?? null, action.tier);
            else ctx.startGashapon?.([result], action.tier);
          } catch (e: unknown) {
            const err = e as { response?: { data?: { detail?: string } } };
            toast.error(err.response?.data?.detail ?? "Error al lanzar la cápsula");
          }
        },
      });
      return;
    }

    case "gashapon-triple": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      const cfg = TIER_CONFIG[action.tier];
      worldCards.openConfirm(anchor, {
        title: `🎲 Triple Suerte ${cfg.label}`,
        lines: ["3 cápsulas a la vez — mayor chance de Legendaria"],
        price: { amount: TRIPLE_COST, currency: "frijolito" },
        holdMs: 1200,
        onConfirm: async () => {
          try {
            const res = await axios.post(
              `${API_BASE}/shop/capsule/triple-suerte`,
              { user_id: ctx.userId, tier: action.tier },
              { headers: { Authorization: `Bearer ${ctx.token}` } },
            );
            await ctx.refreshBalances();
            const results: GashaponRollResult[] = Array.isArray(res.data.items)
              ? res.data.items.map((it: GashaponRollResult) => ({ ...it, is_legendary: it.is_legendary ?? false }))
              : [];
            worldCards.close();
            if (results.length > 0) {
              if (ctx.playCapsule) ctx.playCapsule(results, canvas?.lastHit?.() ?? null, action.tier);
              else ctx.startGashapon?.(results, action.tier);
            }
          } catch (e: unknown) {
            const err = e as { response?: { data?: { detail?: string } } };
            toast.error(err.response?.data?.detail ?? "Error en Triple Suerte");
          }
        },
      });
      return;
    }

    case "gashapon-odds": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      const cfg = TIER_CONFIG[action.tier];
      void (async () => {
        let pityLine = "";
        try {
          const res = await axios.get(`${API_BASE}/shop/capsule/pity`, {
            headers: { Authorization: `Bearer ${ctx.token}` },
          });
          const pity = res.data as Record<string, number>;
          const count = pity[action.tier] ?? 0;
          pityLine = `Pity: ${count} / ${cfg.pityLimit} tiradas`;
        } catch { /* ignore */ }
        worldCards.openInfo(anchor, {
          title: `📊 Odds ${cfg.label}`,
          lines: [
            pityLine || null,
            ...cfg.probs.map((p) => `${p.label}: ${p.pct}`),
          ].filter(Boolean) as string[],
        });
      })();
      return;
    }

    case "salas":
      // F4: redirige al cenote diegético
      dispatch({ type: "FOCUS", focus: { kind: "spot", area: "piramide", id: "cenote" } });
      canvas?.setDraftMode?.(true);
      return;

    case "bubble-close":
      return;

    // ── F3: Mochila diegética ──────────────────────────────────────────────

    case "album": {
      canvas?.openAlbum?.();
      return;
    }

    case "album-page": {
      canvas?.setAlbumPage?.(action.page);
      return;
    }

    case "card": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      const { cardId } = action;

      // Trofeo: si el usuario tiene las 54 cartas distintas → canjear
      worldCards.openInfo(anchor, {
        title: `Carta #${cardId}`,
        lines: [],
        actions: [
          {
            label: "💰 Vender",
            onClick: () => {
              worldCards.close();
              dispatch({
                type: "OPEN_SHEET",
                sheet: {
                  kind: "text",
                  title: "Precio en FRJ",
                  placeholder: "Ej. 10",
                  inputMode: "numeric",
                  onSubmit: async (val: string) => {
                    const price = parseInt(val, 10);
                    if (!price || price <= 0) return;
                    try {
                      const invId = action.inventoryId ?? cardId;
                      await axios.post(
                        `${API_BASE}/market/inventory/list`,
                        { inventory_id: invId, quantity: 1, price_gal: price },
                        { headers: { Authorization: `Bearer ${ctx.token}` } },
                      );
                      await ctx.refreshInventory?.();
                      await ctx.refreshBalances();
                      toast.ok("Carta listada en el mercado");
                    } catch {
                      toast.error("Error al listar la carta");
                    }
                  },
                },
              });
            },
          },
          {
            label: "🔥 Fundir",
            variant: "secondary" as const,
            onClick: () => {
              worldCards.close();
              routeHotspot({ kind: "forge", op: "melt", cardId, isFirstEdition: false, label: `Carta #${cardId}` }, ctx);
            },
          },
        ],
      });
      return;
    }

    case "board": {
      const { boardId } = action;

      // F4: draft mode pick/unpick
      if (action.op === "pick" || action.op === "unpick") {
        const cur = state.draft.boardIds;
        const limit = maxBoards(state.draft.mode);
        if (action.op === "pick") {
          if (!cur.includes(boardId) && cur.length < limit) {
            dispatch({ type: "DRAFT_SET", patch: { boardIds: [...cur, boardId] } });
          } else if (!cur.includes(boardId)) {
            toast.info(`Máximo ${limit} tablita(s) para este modo`);
          }
        } else {
          dispatch({ type: "DRAFT_SET", patch: { boardIds: cur.filter((id) => id !== boardId) } });
        }
        return;
      }

      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;

      worldCards.openInfo(anchor, {
        title: `Tablita #${boardId}`,
        lines: [],
        actions: [
          {
            label: "✏️ Renombrar",
            onClick: () => {
              worldCards.close();
              dispatch({
                type: "OPEN_SHEET",
                sheet: {
                  kind: "text",
                  title: "Nuevo nombre",
                  inputMode: "text",
                  onSubmit: async (name: string) => {
                    try {
                      await axios.put(
                        `${API_BASE}/board/${boardId}/edit`,
                        { name },
                        { headers: { Authorization: `Bearer ${ctx.token}` } },
                      );
                      await ctx.refreshInventory?.();
                      toast.ok("Tabla renombrada");
                    } catch {
                      toast.error("Error al renombrar");
                    }
                  },
                },
              });
            },
          },
          {
            label: "🪙 Cobrar staking",
            onClick: async () => {
              worldCards.close();
              try {
                await axios.post(
                  `${API_BASE}/board/${boardId}/claim-staking`,
                  {},
                  { headers: { Authorization: `Bearer ${ctx.token}` } },
                );
                await ctx.refreshInventory?.();
                await ctx.refreshBalances();
                toast.ok("Staking cobrado");
              } catch {
                toast.error("Error al cobrar staking");
              }
            },
          },
          {
            label: "🏷️ Rentar",
            variant: "secondary" as const,
            onClick: () => {
              worldCards.close();
              dispatch({
                type: "OPEN_SHEET",
                sheet: {
                  kind: "text",
                  title: "Cuota de renta (FRJ)",
                  placeholder: "Ej. 10",
                  inputMode: "numeric",
                  onSubmit: async (val: string) => {
                    const fee = parseInt(val, 10);
                    if (!fee || fee <= 0) return;
                    try {
                      await axios.post(
                        `${API_BASE}/board/${boardId}/list-rent`,
                        { rent_fee_gal: fee, rent_share_owner_pct: 70 },
                        { headers: { Authorization: `Bearer ${ctx.token}` } },
                      );
                      await ctx.refreshInventory?.();
                      toast.ok("Tabla listada para renta");
                    } catch {
                      toast.error("Error al listar para renta");
                    }
                  },
                },
              });
            },
          },
          {
            label: "🔥 Desarmar",
            variant: "secondary" as const,
            onClick: () => {
              worldCards.close();
              worldCards.openConfirm(anchor, {
                title: "Desarmar tablita",
                lines: ["1 AXF · devuelve 16 cartas, conserva 80 % XP"],
                price: { amount: 1, currency: "axoficha" },
                holdMs: 1500,
                onConfirm: async () => {
                  try {
                    await axios.delete(
                      `${API_BASE}/board/${boardId}`,
                      { headers: { Authorization: `Bearer ${ctx.token}` } },
                    );
                    await ctx.refreshInventory?.();
                    await ctx.refreshBalances();
                    toast.ok("Tabla desarmada");
                    worldCards.close();
                  } catch {
                    toast.error("Error al desarmar");
                  }
                },
              });
            },
          },
        ],
      });
      return;
    }

    case "board-new": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      worldCards.openInfo(anchor, {
        title: "Nueva tablita",
        lines: [],
        actions: [
          {
            label: "🎲 Aleatoria (25 FRJ)",
            onClick: () => {
              worldCards.close();
              dispatch({
                type: "OPEN_SHEET",
                sheet: {
                  kind: "text",
                  title: "Nombre de la tabla",
                  placeholder: "Mi Tabla Aleatoria",
                  inputMode: "text",
                  onSubmit: (name: string) => {
                    worldCards.openConfirm(anchor, {
                      title: `Crear: ${name}`,
                      lines: ["Genera 16 cartas aleatorias de tu colección"],
                      price: { amount: 25, currency: "frijolito" },
                      onConfirm: async () => {
                        try {
                          await axios.post(
                            `${API_BASE}/board/create/random`,
                            { name },
                            { headers: { Authorization: `Bearer ${ctx.token}` } },
                          );
                          await ctx.refreshInventory?.();
                          await ctx.refreshBalances();
                          toast.ok("Tabla creada");
                          worldCards.close();
                        } catch {
                          toast.error("Error al crear la tabla");
                        }
                      },
                    });
                  },
                },
              });
            },
          },
          {
            label: "✏️ Diseñar",
            variant: "secondary" as const,
            onClick: () => {
              worldCards.close();
              dispatch({ type: "OPEN_SHEET", sheet: { kind: "board-editor" } });
            },
          },
        ],
      });
      return;
    }

    case "slot-unlock": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      worldCards.openConfirm(anchor, {
        title: "Desbloquear slot de tabla",
        lines: ["Expande tu colección de tablitas"],
        price: { amount: 0, currency: "frijolito" },
        onConfirm: async () => {
          try {
            await axios.post(
              `${API_BASE}/board/slots/unlock`,
              {},
              { headers: { Authorization: `Bearer ${ctx.token}` } },
            );
            await ctx.refreshInventory?.();
            await ctx.refreshBalances();
            toast.ok("Slot desbloqueado");
            worldCards.close();
          } catch {
            toast.error("Error al desbloquear slot");
          }
        },
      });
      return;
    }

    case "pack": {
      const { itemId } = action;
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      worldCards.openConfirm(anchor, {
        title: "Abrir sobre",
        lines: ["¡Obtén tus cartas!"],
        price: { amount: 0, currency: "frijolito" },
        onConfirm: async () => {
          try {
            const opened = await storeService.openBooster(itemId, ctx.token);
            await ctx.refreshInventory?.();
            (ctx.playUnboxing ?? ctx.startUnboxing)?.(opened?.cards ?? [], opened?.pack ?? {}, opened?.tx_blockchain ?? "");
            worldCards.close();
          } catch {
            toast.error("Error al abrir el sobre");
          }
        },
      });
      return;
    }

    case "staking": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      worldCards.openInfo(anchor, {
        title: "Staking acumulado",
        lines: ["FRJ generados por tus tablitas en juego"],
        actions: [
          {
            label: "🪙 Cobrar todo",
            onClick: async () => {
              worldCards.close();
              try {
                await axios.post(
                  `${API_BASE}/board/claim-staking/all`,
                  {},
                  { headers: { Authorization: `Bearer ${ctx.token}` } },
                );
                await ctx.refreshInventory?.();
                await ctx.refreshBalances();
                toast.ok("Staking cobrado");
              } catch {
                toast.error("Error al cobrar staking");
              }
            },
          },
        ],
      });
      return;
    }

    // ── F4: Cenote de salas ────────────────────────────────────────────────────

    case "play": {
      const { state: s, dispatch: d } = ctx;
      if (s.game) {
        d({ type: "FOCUS", focus: { kind: "spot", area: "piramide", id: "mesa-partida" } });
        return;
      }
      const isCenote = s.focus.kind === "spot" && s.focus.id === "cenote";
      if (!isCenote) {
        d({ type: "FOCUS", focus: { kind: "spot", area: "piramide", id: "cenote" } });
        canvas?.setDraftMode?.(true);
        return;
      }
      const msg = draftReady(s.draft);
      if (msg) {
        toast.info(msg);
        return;
      }
      // Draft completo → confirmar y entrar
      void _enterGame(ctx);
      return;
    }

    case "axo": {
      ctx.dispatch({ type: "DRAFT_SET", patch: { axoId: Number(action.axoId) } });
      return;
    }

    case "axo-unavailable": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return;
      const { axoId, axoState } = action;
      const items: { icon: string; label: string; action: HotspotAction }[] = [
        { icon: "🍖", label: "Alimentar", action: { kind: "axo-feed", axoId, food: "pellet" } as unknown as HotspotAction },
      ];
      if (axoState === "sleeping") {
        items.push({ icon: "☀️", label: "Despertar", action: { kind: "axo-wake", axoId } as unknown as HotspotAction });
      } else {
        items.push({ icon: "💤", label: "Dormir", action: { kind: "axo-sleep", axoId } as unknown as HotspotAction });
      }
      if (axoState === "waiting_settlement") {
        items.push({ icon: "⏳", label: "Liquidar", action: { kind: "axo-settle", axoId } as unknown as HotspotAction });
      }
      if (axoState === "playing") {
        items.push({ icon: "↩", label: "Recuperar", action: { kind: "axo-recall", axoId } as unknown as HotspotAction });
      }
      eng.showBubbles(anchor, items, { yOffset: 0.8 });
      return;
    }

    case "mode-menu": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return;
      const paidOk = ctx.paidEntriesEnabled !== false;
      eng.showBubbles(anchor, [
        { icon: "🤖", label: "Contra CPU", action: { kind: "set-mode", mode: "cpu" } as unknown as HotspotAction },
        { icon: "🎤", label: "En vivo", action: { kind: "set-mode", mode: "solo" } as unknown as HotspotAction, disabled: !paidOk },
        { icon: "🎲", label: "Multi auto", action: { kind: "set-mode", mode: "multi-auto" } as unknown as HotspotAction, disabled: !paidOk },
        { icon: "🕹️", label: "Multi manual", action: { kind: "set-mode", mode: "multi-manual" } as unknown as HotspotAction, disabled: !paidOk },
        { icon: "🏠", label: "Hostear", action: { kind: "set-mode", mode: "hosted-host" } as unknown as HotspotAction, disabled: !paidOk },
      ], { yOffset: 0.9 });
      return;
    }

    case "room": {
      ctx.dispatch({ type: "DRAFT_SET", patch: { room: action.room } });
      return;
    }

    case "multiplier": {
      ctx.dispatch({ type: "DRAFT_SET", patch: { multiplier: action.value } as Partial<import("@/state/worldState").PlayDraft> });
      return;
    }

    case "hosted-room": {
      const { roomId } = action;
      const d = ctx.state.draft;
      if (!d.axoId || d.boardIds.length === 0) {
        toast.info("Elige tu Axolotito y tablita antes de unirte");
        return;
      }
      if (!d.budget) {
        ctx.dispatch({
          type: "OPEN_SHEET",
          sheet: {
            kind: "budget",
            onSubmit: (budget) => {
              ctx.dispatch({ type: "DRAFT_SET", patch: { budget, hostedRoomId: roomId, mode: "hosted" } });
              void _joinHostedRoom(ctx, roomId, budget);
            },
          },
        });
        return;
      }
      void _joinHostedRoom(ctx, roomId, d.budget);
      return;
    }

    case "lobby-self": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return;
      const { ready, roomId } = action;
      eng.showBubbles(anchor, [
        {
          icon: ready ? "↩" : "✅",
          label: ready ? "No listo" : "Listo",
          action: { kind: "lobby-toggle-ready", ready, roomId } as unknown as HotspotAction,
        },
        { icon: "🚪", label: "Salir", action: { kind: "lobby-leave", roomId } as unknown as HotspotAction },
      ]);
      return;
    }

    case "lobby-kick": {
      void (async () => {
        try {
          await multiplayerService.kick(ctx.token, action.roomId, action.axolotitoId);
          toast.ok("Jugador expulsado");
        } catch { toast.error("Error al expulsar"); }
      })();
      return;
    }

    case "lobby-start": {
      void (async () => {
        try {
          await multiplayerService.startCountdown(ctx.token, action.roomId);
          toast.ok("¡Cuenta regresiva iniciada!");
        } catch { toast.error("Error al iniciar cuenta"); }
      })();
      return;
    }

    case "focus-mochila": {
      ctx.dispatch({ type: "FOCUS", focus: { kind: "spot", area: "santuario", id: "mochila" } });
      return;
    }

    case "set-mode": {
      const modeMap: Record<string, import("@/state/worldState").PlayDraft["mode"]> = {
        cpu: "cpu",
        solo: "solo",
        "multi-auto": "multi",
        "multi-manual": "multi",
        "hosted-host": "hosted",
      };
      const playModeMap: Record<string, import("@/state/worldState").PlayDraft["playMode"]> = {
        "multi-auto": "auto",
        "multi-manual": "manual",
      };
      if (action.mode === "hosted-host") {
        ctx.abrirHosting(null);
        return;
      }
      ctx.dispatch({
        type: "DRAFT_SET",
        patch: {
          mode: modeMap[action.mode],
          playMode: playModeMap[action.mode],
          boardIds: [],
          room: undefined,
        },
      });
      return;
    }

    case "lobby-toggle-ready": {
      const fn = action.ready ? multiplayerService.unready : multiplayerService.ready;
      void (async () => {
        try {
          await fn(ctx.token, action.roomId);
        } catch { toast.error("Error al actualizar estado"); }
      })();
      return;
    }

    case "lobby-leave": {
      ctx.dispatch({ type: "SET_GAME", game: null });
      return;
    }

    case "axo-feed": {
      void (async () => {
        try {
          await multiplayerService.feed(ctx.token, Number(action.axoId), action.food);
          toast.ok("Axolotito alimentado");
          await ctx.refreshBalances();
        } catch { toast.error("Error al alimentar"); }
      })();
      return;
    }

    case "axo-sleep": {
      void (async () => {
        try {
          await multiplayerService.sleep(ctx.token, Number(action.axoId));
          toast.ok("Axolotito durmiendo");
        } catch { toast.error("Error al dormir"); }
      })();
      return;
    }

    case "axo-wake": {
      void (async () => {
        try {
          await multiplayerService.wake(ctx.token, Number(action.axoId));
          toast.ok("Axolotito despertado");
        } catch { toast.error("Error al despertar"); }
      })();
      return;
    }

    case "axo-settle": {
      void (async () => {
        try {
          await multiplayerService.settle(ctx.token, Number(action.axoId));
          toast.ok("Sesión liquidada");
          await ctx.refreshBalances();
        } catch { toast.error("Error al liquidar"); }
      })();
      return;
    }

    case "axo-recall": {
      void (async () => {
        try {
          await multiplayerService.recall(ctx.token, Number(action.axoId));
          toast.ok("Recuperación solicitada");
        } catch { toast.error("Error al recuperar"); }
      })();
      return;
    }

    // ── F6a: Santuario diegético ─────────────────────────────────────────────

    case "egg-hatch": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      worldCards.openConfirm(anchor, {
        title: "Eclosionar huevo",
        lines: ["El axolotito rompe el cascarón"],
        price: { amount: 0, currency: "frijolito" },
        holdMs: 800,
        onConfirm: async () => {
          try {
            const result = await santuarioService.hatchEgg(action.incId, ctx.token);
            await ctx.refreshInventory?.();
            const name = result?.axolotito?.name ?? "Axolotito";
            const anchor2 = canvas?.lastHit?.() ?? anchor;
            worldCards.openInfo(anchor2, {
              title: `¡Nacio ${name}!`,
              lines: [
                result?.axolotito?.level ? `Nivel ${result.axolotito.level}` : null,
                result?.axolotito?.energy != null ? `Energía ${result.axolotito.energy}` : null,
              ].filter(Boolean) as string[],
            });
          } catch { toast.error("Error al eclosionar"); }
        },
      });
      return;
    }

    case "egg-padrino": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      worldCards.openConfirm(anchor, {
        title: `Padrino: ${action.padrinoName}`,
        lines: ["Inicia el imprinting con este axolotito"],
        price: { amount: 0, currency: "frijolito" },
        holdMs: 600,
        onConfirm: async () => {
          try {
            await santuarioService.startImprinting(action.incId, action.padrinoAxoId, ctx.token);
            toast.ok("Imprinting iniciado");
            worldCards.close();
          } catch { toast.error("Error al iniciar imprinting"); }
        },
      });
      return;
    }

    case "egg-accelerate": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      worldCards.openConfirm(anchor, {
        title: "Acelerar incubación",
        lines: ["Consume AXF para reducir el tiempo"],
        price: { amount: 5, currency: "axoficha" },
        holdMs: 800,
        onConfirm: async () => {
          try {
            await santuarioService.accelerateCave(ctx.token);
            await ctx.refreshInventory?.();
            toast.ok("Incubación acelerada");
            worldCards.close();
          } catch { toast.error("Error al acelerar"); }
        },
      });
      return;
    }

    case "axo-study": {
      void (async () => {
        try {
          await santuarioService.stakeAxolotito(action.axoId, "studying", ctx.token);
          toast.ok("Axolotito estudiando");
          await ctx.refreshBalances();
        } catch { toast.error("Error al iniciar estudio"); }
      })();
      return;
    }

    case "axo-rest": {
      void (async () => {
        try {
          await santuarioService.stakeAxolotito(action.axoId, "resting", ctx.token);
          toast.ok("Axolotito descansando");
        } catch { toast.error("Error al descansar"); }
      })();
      return;
    }

    case "axo-unstake": {
      void (async () => {
        try {
          await santuarioService.unstakeAxolotito(action.axoId, ctx.token);
          toast.ok("Axolotito de vuelta en sala");
        } catch { toast.error("Error al recuperar"); }
      })();
      return;
    }

    case "axo-claim": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      worldCards.openConfirm(anchor, {
        title: "Cobrar recompensas",
        lines: ["FRJ acumulados por el axolotito"],
        price: { amount: 0, currency: "frijolito" },
        holdMs: 600,
        onConfirm: async () => {
          try {
            await santuarioService.claimAxolotitoStaking(action.axoId, ctx.token);
            await ctx.refreshBalances();
            toast.ok("Recompensas cobradas");
            worldCards.close();
          } catch { toast.error("Error al cobrar"); }
        },
      });
      return;
    }

    case "axo-set-main": {
      void (async () => {
        try {
          await santuarioService.setMainAxolotito(action.axoId, ctx.token);
          toast.ok("Axolotito principal actualizado");
        } catch { toast.error("Error al cambiar principal"); }
      })();
      return;
    }

    case "axo-equip": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      if (action.itemId === null) {
        // Quitar accesorio
        worldCards.openConfirm(anchor, {
          title: `Quitar: ${action.slot}`,
          lines: [],
          price: { amount: 0, currency: "frijolito" },
          holdMs: 400,
          onConfirm: async () => {
            try {
              await axios.post(
                `${API_BASE}/auth/axolotitos/${action.axoId}/unequip`,
                { slot: action.slot },
                { headers: { Authorization: `Bearer ${ctx.token}` } },
              );
              toast.ok("Accesorio retirado");
              worldCards.close();
            } catch { toast.error("Error al quitar accesorio"); }
          },
        });
      } else {
        worldCards.openConfirm(anchor, {
          title: `Equipar: ${action.label}`,
          lines: [`Slot: ${action.slot}`],
          price: { amount: 0, currency: "frijolito" },
          holdMs: 400,
          onConfirm: async () => {
            try {
              await axios.post(
                `${API_BASE}/auth/axolotitos/${action.axoId}/equip`,
                { slot: action.slot, item_id: action.itemId },
                { headers: { Authorization: `Bearer ${ctx.token}` } },
              );
              toast.ok("Accesorio equipado");
              worldCards.close();
            } catch { toast.error("Error al equipar"); }
          },
        });
      }
      return;
    }

    case "axo-cave": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      void (async () => {
        try {
          const data = await santuarioService.fetchCaveData(action.axoId, ctx.token);
          const equippedIds: number[] = Array.isArray(data?.equipped_items) ? data.equipped_items : [];
          worldCards.openInfo(anchor, {
            title: "Cueva del Axolotito",
            lines: equippedIds.length
              ? [`Ítems equipados: ${equippedIds.join(", ")}`]
              : ["Sin ítems de cueva equipados"],
          });
        } catch { toast.error("Error al cargar cueva"); }
      })();
      return;
    }

    case "axo-stats": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      worldCards.openInfo(anchor, {
        title: action.name,
        lines: [
          `Nivel ${action.level}`,
          `Energía ${action.energy}`,
        ],
      });
      return;
    }

    case "decor-set": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      worldCards.openConfirm(anchor, {
        title: action.itemId === null ? `Quitar decoración` : `Colocar: ${action.label}`,
        lines: [],
        price: { amount: 0, currency: "frijolito" },
        holdMs: 500,
        onConfirm: async () => {
          try {
            const newDecor = { ...action.currentDecor, [action.slotId]: action.itemId };
            await decorService.updateDecoraciones(ctx.token, newDecor);
            toast.ok(action.itemId === null ? "Decoración retirada" : "Decoración colocada");
            worldCards.close();
          } catch { toast.error("Error al actualizar decoración"); }
        },
      });
      return;
    }

    case "decor-buy": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      worldCards.openConfirm(anchor, {
        title: `Comprar: ${action.label}`,
        lines: [],
        price: { amount: action.priceGal, currency: "frijolito" },
        holdMs: 800,
        onConfirm: async () => {
          try {
            await decorService.buyDecorItem(ctx.token, ctx.userId, action.itemId);
            // Equipar automáticamente tras compra
            const newDecor = { ...action.currentDecor, [action.slotId]: action.itemId };
            await decorService.updateDecoraciones(ctx.token, newDecor);
            await ctx.refreshBalances();
            toast.ok(`Decoración comprada y colocada`);
            worldCards.close();
          } catch { toast.error("Error al comprar decoración"); }
        },
      });
      return;
    }

    case "settings": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return;
      const soundOn = typeof window !== "undefined"
        ? localStorage.getItem("sound_effects_enabled") !== "false"
        : true;
      eng.showBubbles(anchor, [
        { icon: "🎚", label: "Calidad", action: { kind: "settings-quality", tier: "auto" } as unknown as HotspotAction },
        { icon: soundOn ? "🔊" : "🔇", label: "Sonido", action: { kind: "settings-sound" } as unknown as HotspotAction },
        { icon: "🔁", label: "Tutorial", action: { kind: "settings-tutorial" } as unknown as HotspotAction },
        { icon: "🚪", label: "Salir", action: { kind: "settings-logout" } as unknown as HotspotAction },
      ], { yOffset: 0.8 });
      return;
    }

    case "settings-quality": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return;
      eng.showBubbles(anchor, [
        { icon: "✨", label: "Auto", action: { kind: "settings-quality", tier: "auto" } as unknown as HotspotAction },
        { icon: "🔥", label: "Alta", action: { kind: "settings-quality", tier: "alta" } as unknown as HotspotAction },
        { icon: "⚡", label: "Media", action: { kind: "settings-quality", tier: "media" } as unknown as HotspotAction },
        { icon: "🌿", label: "Ligera", action: { kind: "settings-quality", tier: "ligera" } as unknown as HotspotAction },
      ], { yOffset: 0.8 });

      // Si ya es un tier concreto (no "auto" en la burbuja padre), aplicarlo
      if (action.tier !== "auto" || !eng) {
        setQualitySetting(action.tier);
        if (action.tier !== "auto") {
          ctx.applyQuality?.(action.tier as import("@/components/world3d/qualityTier").QualityTier);
          toast.ok(`Calidad: ${action.tier}`);
          eng.hideBubbles();
        }
      }
      return;
    }

    case "settings-sound": {
      if (typeof window === "undefined") return;
      const current = localStorage.getItem("sound_effects_enabled") !== "false";
      localStorage.setItem("sound_effects_enabled", (!current).toString());
      toast.ok(current ? "Sonido desactivado" : "Sonido activado");
      return;
    }

    case "settings-tutorial": {
      ctx.onResetTutorial?.();
      toast.ok("Tutorial reiniciado");
      return;
    }

    case "settings-logout": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) { ctx.logout?.(); return; }
      worldCards.openConfirm(anchor, {
        title: "Cerrar sesión",
        lines: [],
        price: { amount: 0, currency: "frijolito" },
        holdMs: 800,
        onConfirm: () => { ctx.logout?.(); worldCards.close(); },
      });
      return;
    }

    case "moon": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      void (async () => {
        try {
          const status = await rewardsService.fetchLunarStatus(ctx.token);
          const canClaim = status.can_claim;
          const day = status.streak_day ?? 0;
          const reward = status.today_reward?.amount ?? 0;
          if (canClaim) {
            worldCards.openConfirm(anchor, {
              title: `Ciclo Lunar — Día ${day} de 7`,
              lines: [`Recompensa: ${reward} FRJ`],
              price: { amount: 0, currency: "frijolito" },
              holdMs: 800,
              onConfirm: async () => {
                try {
                  await rewardsService.claimLunarDay(ctx.token);
                  await ctx.refreshBalances();
                  toast.ok(`Dia ${day} reclamado`);
                  worldCards.close();
                } catch { toast.error("Error al reclamar recompensa lunar"); }
              },
            });
          } else {
            worldCards.openInfo(anchor, {
              title: `Ciclo Lunar — Día ${day} de 7`,
              lines: [
                "Ya reclamaste hoy",
                status.next_claim_at ? `Próximo: ${new Date(status.next_claim_at).toLocaleTimeString()}` : null,
              ].filter(Boolean) as string[],
            });
          }
        } catch { toast.error("Error al cargar estado lunar"); }
      })();
      return;
    }

    case "friend-request": {
      void (async () => {
        try {
          if (action.op === "accept") {
            await axios.post(
              `${API_BASE}/social/friends/accept/${action.requestId}`,
              null,
              { headers: { Authorization: `Bearer ${ctx.token}` } },
            );
            toast.ok(`Amistad con ${action.fromNick} aceptada`);
          } else {
            await axios.post(
              `${API_BASE}/social/friends/reject/${action.requestId}`, null,
              { headers: { Authorization: `Bearer ${ctx.token}` } },
            );
            toast.info(`Solicitud de ${action.fromNick} rechazada`);
          }
        } catch { toast.error("Error al responder solicitud"); }
      })();
      return;
    }

    case "basket-search": {
      dispatch({
        type: "OPEN_SHEET",
        sheet: {
          kind: "text",
          title: "Buscar jugador",
          placeholder: "Nickname o ID",
          inputMode: "text",
          onSubmit: async (query: string) => {
            if (!query.trim()) return;
            try {
              const res = await axios.get(
                `${API_BASE}/social/friends/search?q=${encodeURIComponent(query)}`,
                { headers: { Authorization: `Bearer ${ctx.token}` } },
              );
              const results = Array.isArray(res.data) ? res.data : [];
              const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
              if (!anchor) return;
              if (results.length === 0) {
                worldCards.openInfo(anchor, { title: "Sin resultados", lines: [`No se encontró "${query}"`] });
                return;
              }
              const first = results[0] as { user_id: string; nickname?: string };
              worldCards.openInfo(anchor, {
                title: first.nickname ?? first.user_id,
                lines: [`Jugador encontrado`],
                actions: [
                  {
                    label: "Agregar amigo",
                    onClick: async () => {
                      worldCards.close();
                      try {
                        await axios.post(
                          `${API_BASE}/social/friends/request`,
                          { target_user_id: first.user_id },
                          { headers: { Authorization: `Bearer ${ctx.token}` } },
                        );
                        toast.ok("Solicitud enviada");
                      } catch { toast.error("Error al enviar solicitud"); }
                    },
                  },
                ],
              });
            } catch { toast.error("Error al buscar"); }
          },
        },
      });
      return;
    }

    case "basket-invite": {
      void (async () => {
        try {
          const res = await axios.get(`${API_BASE}/referrals/code`, {
            headers: { Authorization: `Bearer ${ctx.token}` },
          });
          const link = (res.data as { share_link?: string })?.share_link ?? "";
          if (navigator.clipboard) {
            await navigator.clipboard.writeText(link);
            toast.ok("Enlace de invitación copiado");
          } else {
            toast.info(`Código: ${link}`);
          }
        } catch { toast.error("Error al obtener código de referido"); }
      })();
      return;
    }

    case "legacy-claim": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return;
      worldCards.openConfirm(anchor, {
        title: "Reclamar recompensa Fundador",
        lines: ["Solo los fundadores pueden reclamar este bono"],
        price: { amount: 0, currency: "frijolito" },
        holdMs: 1000,
        onConfirm: async () => {
          try {
            await santuarioService.claimLegacy(ctx.userId, ctx.token);
            await ctx.refreshBalances();
            toast.ok("Recompensa fundador reclamada");
            worldCards.close();
          } catch { toast.error("Error al reclamar"); }
        },
      });
      return;
    }

    case "earn": {
      if (action.op === "claim-all") {
        const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
        if (!anchor) return;
        worldCards.openConfirm(anchor, {
          title: "Cobrar todo el staking",
          lines: ["FRJ acumulados por todos tus axolotitos"],
          price: { amount: 0, currency: "frijolito" },
          holdMs: 600,
          onConfirm: async () => {
            try {
              await santuarioService.claimAllStaking(ctx.token);
              await ctx.refreshBalances();
              toast.ok("Staking cobrado");
              worldCards.close();
            } catch { toast.error("Error al cobrar staking"); }
          },
        });
      } else {
        // referral-copy
        routeHotspot({ kind: "basket-invite" }, ctx);
      }
      return;
    }

    default: {
      const _exhaustive: never = action;
      void _exhaustive;
    }
  }
}

// ── F4: helpers de flujo de partida ───────────────────────────────────────────

async function _enterGame(ctx: RouterCtx): Promise<void> {
  const { state, dispatch, toast } = ctx;
  const { draft } = state;
  if (!draft.axoId || !draft.room) return;
  const boardId = draft.boardIds[0];

  if (draft.mode === "cpu") {
    dispatch({
      type: "SET_GAME",
      game: { kind: "cpu", axoId: draft.axoId, boardId, room: draft.room, replay: 0 },
    });
    dispatch({ type: "DRAFT_RESET" });
    return;
  }

  if (draft.mode === "solo") {
    try {
      const res = await multiplayerService.solo(ctx.token, draft.axoId, boardId, draft.room);
      dispatch({ type: "SET_GAME", game: { kind: "solo", axoId: draft.axoId, roomId: res.room_id } });
      dispatch({ type: "DRAFT_RESET" });
    } catch (e: unknown) {
      const err = e as { response?: { data?: { detail?: string } } };
      toast.error(err.response?.data?.detail ?? "Error al iniciar partida solo");
    }
    return;
  }

  if (draft.mode === "multi") {
    if (!draft.budget) {
      dispatch({
        type: "OPEN_SHEET",
        sheet: {
          kind: "budget",
          onSubmit: (budget) => {
            dispatch({ type: "DRAFT_SET", patch: { budget } });
            void _enterGame({ ...ctx, state: { ...ctx.state, draft: { ...ctx.state.draft, budget } } });
          },
        },
      });
      return;
    }
    try {
      const res = await multiplayerService.register(
        ctx.token,
        draft.axoId,
        draft.room,
        draft.boardIds,
        draft.budget,
        draft.playMode ?? "auto",
      );
      dispatch({
        type: "SET_GAME",
        game: { kind: "multi", axoId: draft.axoId, roomId: res.room_id, playMode: draft.playMode ?? "auto" },
      });
      dispatch({ type: "DRAFT_RESET" });
    } catch (e: unknown) {
      const err = e as { response?: { data?: { detail?: string } } };
      toast.error(err.response?.data?.detail ?? "Error al registrarse");
    }
    return;
  }
}

async function _joinHostedRoom(ctx: RouterCtx, roomId: number, budget: import("@/state/worldState").Budget): Promise<void> {
  const { state, dispatch, toast } = ctx;
  const { draft } = state;
  if (!draft.axoId) return;
  try {
    await multiplayerService.joinRoom(
      ctx.token,
      roomId,
      draft.axoId,
      draft.boardIds,
      budget,
      draft.playMode ?? "auto",
    );
    dispatch({
      type: "SET_GAME",
      game: { kind: "lobby", axoId: draft.axoId, roomId, isHost: false },
    });
    dispatch({ type: "DRAFT_RESET" });
    dispatch({ type: "FOCUS", focus: { kind: "spot", area: "piramide", id: "mesa-partida" } });
  } catch (e: unknown) {
    const err = e as { response?: { status?: number; data?: { detail?: string } } };
    if (err.response?.status === 403) {
      // Sala con contraseña
      dispatch({
        type: "OPEN_SHEET",
        sheet: {
          kind: "text",
          title: "Contraseña de la sala",
          placeholder: "Contraseña",
          inputMode: "text",
          onSubmit: async (password: string) => {
            try {
              await multiplayerService.joinRoom(
                ctx.token,
                roomId,
                draft.axoId!,
                draft.boardIds,
                budget,
                draft.playMode ?? "auto",
                password,
              );
              dispatch({ type: "SET_GAME", game: { kind: "lobby", axoId: draft.axoId!, roomId, isHost: false } });
              dispatch({ type: "DRAFT_RESET" });
              dispatch({ type: "FOCUS", focus: { kind: "spot", area: "piramide", id: "mesa-partida" } });
            } catch {
              toast.error("Contraseña incorrecta");
            }
          },
        },
      });
      return;
    }
    toast.error(err.response?.data?.detail ?? "Error al unirse a la sala");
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
