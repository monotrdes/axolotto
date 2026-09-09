/**
 * Rutas del Tianguis (Banco, Reciclón, Sobrecitos, Adopción, Trajineras).
 * Solo mover código de hotspotRouter.ts — sin cambios semánticos (F7).
 */
import type { HotspotAction } from "@/components/world3d/hotspots";
import type { RouterCtx } from "@/components/play/hotspotRouter";
import * as storeService from "@/services/storeService";

export function routeTianguis(action: HotspotAction, ctx: RouterCtx): boolean {
  const { toast, canvas, worldCards, dispatch } = ctx;

  switch (action.kind) {
    case "stall": {
      if (action.id !== "booster") canvas?.setShopActive?.("booster", false);
      if (action.id !== "adopcion") canvas?.setShopActive?.("adopcion", false);
      worldCards.close();

      switch (action.id) {
        case "fountain":
          canvas?.focus("fountain");
          dispatch({ type: "OPEN_SHEET", sheet: { kind: "mp-checkout" } });
          return true;
        case "booster":
          if (!ctx.shopEnabled) { toast.info("Las recompensas aleatorias compradas están deshabilitadas."); return true; }
          canvas?.focus("booster");
          canvas?.setShopActive?.("booster", true);
          return true;
        case "adopcion":
          if (!ctx.shopEnabled) { toast.info("La tienda de artículos de precio fijo está deshabilitada."); return true; }
          canvas?.focus("adopcion");
          canvas?.setShopActive?.("adopcion", true);
          return true;
        case "forja":
        case "reciclon":
          canvas?.focus("forja");
          toast.info("Toca una carta repetida en tu álbum para reciclarla o fundirla 🃏");
          return true;
        case "forja-yunque":
          canvas?.focus("forja");
          toast.info("Toca una carta repetida en tu álbum para fundirla ⚒");
          return true;
        case "p2p":
          canvas?.focus("p2p");
          return true;
        default:
          return true;
      }
    }

    case "pack-menu": {
      const item = ctx.storeItems.find((i) => i.id === action.itemId);
      if (!item) return true;
      const engine = canvas?.engine?.();
      if (!engine) return true;
      return true;
    }

    case "buy-booster": {
      const item = ctx.storeItems.find((i) => i.id === action.itemId);
      if (!item) return true;
      if (!ctx.shopEnabled) { toast.info("Recompensas aleatorias deshabilitadas."); return true; }

      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;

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
      return true;
    }

    case "buy-egg": {
      const item = ctx.storeItems.find((i) => i.id === action.itemId);
      if (!item) return true;
      if (!ctx.shopEnabled) { toast.info("Tienda de artículos de precio fijo deshabilitada."); return true; }

      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "odds": {
      const item = ctx.storeItems.find((i) => i.id === action.itemId);
      if (!item) return true;
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone() ?? null;
      if (!anchor) return true;
      worldCards.openInfo(anchor, {
        title: `Odds: ${item.name ?? "Sobre"}`,
        lines: (item.drop_odds ?? []).map(
          (r: { label: string; pct: number }) => `${r.label}: ${r.pct.toFixed(1)}%`
        ),
      });
      return true;
    }

    case "reciclon": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "forge": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "p2p": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    default:
      return false;
  }
}
