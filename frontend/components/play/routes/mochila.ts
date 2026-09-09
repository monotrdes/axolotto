/**
 * Rutas de la Mochila (petate 3D: álbum, tablitas, sobres, staking).
 * Solo mover código de hotspotRouter.ts — sin cambios semánticos (F7).
 */
import axios from "axios";
import { API_BASE } from "@/lib/api";
import type { HotspotAction } from "@/components/world3d/hotspots";
import type { RouterCtx } from "@/components/play/hotspotRouter";
import * as storeService from "@/services/storeService";
import { maxBoards } from "@/lib/playRules";
import { routeTianguis } from "./tianguis";

export function routeMochila(action: HotspotAction, ctx: RouterCtx): boolean {
  const { toast, canvas, worldCards, dispatch, state } = ctx;

  switch (action.kind) {
    case "bubble-close":
      return true;

    case "album": {
      canvas?.openAlbum?.();
      return true;
    }

    case "album-page": {
      canvas?.setAlbumPage?.(action.page);
      return true;
    }

    case "card": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
      const { cardId } = action;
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
              routeTianguis({ kind: "forge", op: "melt", cardId, isFirstEdition: false, label: `Carta #${cardId}` } as Parameters<typeof routeTianguis>[0], ctx);
            },
          },
        ],
      });
      return true;
    }

    case "board": {
      const { boardId } = action;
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
        return true;
      }

      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;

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
      return true;
    }

    case "board-new": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "slot-unlock": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "pack": {
      const { itemId } = action;
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "staking": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    default:
      return false;
  }
}
