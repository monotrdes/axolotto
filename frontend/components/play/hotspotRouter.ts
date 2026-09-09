import axios from "axios";
import type { Dispatch } from "react";
import { API_BASE } from "@/lib/api";
import type { GameCanvasHandle } from "@/components/world/GameCanvas";
import type { AmigoData } from "@/services/mapBackendAxolotito";
import type { LegacyPayload, LegacyTab, WorldAction, WorldState } from "@/state/worldState";
import type { HotspotAction } from "@/components/world3d/hotspots";
import * as storeService from "@/services/storeService";
import type { WorldCardsCtx } from "./hotspotRouterTypes";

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
  startUnboxing: (cards: any[], pack: any, tx: string) => void;
  /** F3: refetch del inventario del petate y push al motor. */
  refreshInventory?: () => Promise<void>;
}

/**
 * Único punto donde un HotspotAction del diorama se convierte en estado/API.
 * Switch exhaustivo por action.kind.
 */
export function routeHotspot(action: HotspotAction, ctx: RouterCtx): void {
  const { state, dispatch, toast, canvas, worldCards } = ctx;
  const legacy = (tab: LegacyTab, payload?: LegacyPayload) =>
    dispatch({ type: "OPEN_SHEET", sheet: { kind: "legacy", tab, payload } });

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
                      ctx.startUnboxing(opened?.cards ?? [], item, opened?.tx_blockchain ?? "");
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
            ctx.startUnboxing(opened?.cards ?? [], opened?.pack ?? {}, opened?.tx_blockchain ?? "");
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
    // F3: mochila/cartas/tablas/inventario → petate diegético en el Santuario
    case "inventario": case "mochila": case "cartas": case "tablas":
      dispatch({ type: "FOCUS", focus: { kind: "spot", area: "santuario", id: "mochila" } });
      return;
    case "criadero": case "axolotitos": case "santuario": open("santuario"); return;
    case "banco": dispatch({ type: "OPEN_SHEET", sheet: { kind: "mp-checkout" } }); return;
    // tienda redirige ahora al tianguis 3D
    case "tienda":
      dispatch({ type: "FOCUS", focus: { kind: "area", area: "tianguis" } });
      return;
    case "jugar": case "rankings": case "amigos": case "gashapon": case "gana":
      open(tab as LegacyTab); return;
    default:
      console.warn("routeLegacyTab: destino desconocido", tab);
  }
}
