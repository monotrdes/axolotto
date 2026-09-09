/**
 * Rutas del Santuario (nidos, axolotitos, decoraciones, ajustes, amigos, luna).
 * Solo mover código de hotspotRouter.ts — sin cambios semánticos (F7).
 */
import axios from "axios";
import { API_BASE } from "@/lib/api";
import type { HotspotAction } from "@/components/world3d/hotspots";
import type { RouterCtx } from "@/components/play/hotspotRouter";
import * as santuarioService from "@/services/santuarioService";
import * as decorService from "@/services/decorService";
import * as rewardsService from "@/services/rewardsService";
import { setQualitySetting } from "@/components/world3d/qualityTier";

export function routeSantuario(action: HotspotAction, ctx: RouterCtx): boolean {
  const { toast, canvas, worldCards, dispatch } = ctx;

  switch (action.kind) {
    case "nest": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();

      if (action.state === "locked") {
        if (!eng || !anchor) {
          toast.info("Tienes un webito esperando nido — expande tu cenote");
          return true;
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
        return true;
      }
      if (action.state === "empty") {
        if (!anchor) { toast.info("Adopta un webito en el Tianguis"); return true; }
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
        return true;
      }
      if (action.state === "egg" && action.id != null && eng && anchor) {
        const incId = action.id;
        eng.showBubbles(anchor, [
          { icon: "🐣", label: "Eclosionar", action: { kind: "egg-hatch", incId } as unknown as HotspotAction },
          { icon: "👑", label: "Padrino", action: { kind: "axo-stats", axoId: 0, name: "Padrino", level: 0, energy: 0 } as unknown as HotspotAction },
          { icon: "⚡", label: "Acelerar", action: { kind: "egg-accelerate", incId } as unknown as HotspotAction },
        ], { yOffset: 0.7 });
        return true;
      }
      if (action.state === "axo" && action.id != null && eng && anchor) {
        const axoId = action.id;
        eng.showBubbles(anchor, [
          { icon: "🍖", label: "Alimentar", action: { kind: "axo-feed", axoId } as unknown as HotspotAction },
          { icon: "💤", label: "Dormir", action: { kind: "axo-sleep", axoId } as unknown as HotspotAction },
          { icon: "📚", label: "Estudiar", action: { kind: "axo-study", axoId: Number(axoId) } as unknown as HotspotAction },
          { icon: "ℹ️", label: "Stats", action: { kind: "axo-stats", axoId: Number(axoId), name: "", level: 0, energy: 0 } as unknown as HotspotAction },
        ], { yOffset: 0.7 });
        return true;
      }
      return true;
    }

    case "decor": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return true;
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
          bubbles.push({
            icon: "🛒",
            label: "Comprar",
            action: { kind: "decor" as const, slotId: `${action.slotId}:buy` } as unknown as HotspotAction,
          });
          eng.showBubbles(anchor, bubbles.slice(0, 4), { yOffset: 0.7 });
        } catch { toast.error("Error al cargar decoraciones"); }
      })();
      return true;
    }

    case "friend": {
      const { friendId, op } = action;
      if (!friendId) return true;
      if (op === "like") {
        axios
          .post(`${API_BASE}/social/like/${friendId}`, null, { headers: { Authorization: `Bearer ${ctx.token}` } })
          .then((res) => toast.ok((res.data as { message?: string })?.message || "Like enviado"))
          .catch((e: { response?: { data?: { detail?: string } } }) =>
            toast.error(e.response?.data?.detail || "Error al dar like"));
        return true;
      }
      if (op === "visit") {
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
        return true;
      }
      const amigo = ctx.amigos.find((a) => a.id === friendId);
      ctx.abrirHosting(amigo?.nickname ?? null);
      return true;
    }

    case "basket": {
      const bEng = canvas?.engine?.();
      const bAnchor = canvas?.lastHit?.();
      if (!bEng || !bAnchor) return true;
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
      return true;
    }

    case "egg-hatch": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "egg-padrino": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "egg-accelerate": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "axo-study": {
      void (async () => {
        try {
          await santuarioService.stakeAxolotito(action.axoId, "studying", ctx.token);
          toast.ok("Axolotito estudiando");
          await ctx.refreshBalances();
        } catch { toast.error("Error al iniciar estudio"); }
      })();
      return true;
    }

    case "axo-rest": {
      void (async () => {
        try {
          await santuarioService.stakeAxolotito(action.axoId, "resting", ctx.token);
          toast.ok("Axolotito descansando");
        } catch { toast.error("Error al descansar"); }
      })();
      return true;
    }

    case "axo-unstake": {
      void (async () => {
        try {
          await santuarioService.unstakeAxolotito(action.axoId, ctx.token);
          toast.ok("Axolotito de vuelta en sala");
        } catch { toast.error("Error al recuperar"); }
      })();
      return true;
    }

    case "axo-claim": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "axo-set-main": {
      void (async () => {
        try {
          await santuarioService.setMainAxolotito(action.axoId, ctx.token);
          toast.ok("Axolotito principal actualizado");
        } catch { toast.error("Error al cambiar principal"); }
      })();
      return true;
    }

    case "axo-equip": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
      if (action.itemId === null) {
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
      return true;
    }

    case "axo-cave": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "axo-stats": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
      worldCards.openInfo(anchor, {
        title: action.name,
        lines: [`Nivel ${action.level}`, `Energía ${action.energy}`],
      });
      return true;
    }

    case "decor-set": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "decor-buy": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
      worldCards.openConfirm(anchor, {
        title: `Comprar: ${action.label}`,
        lines: [],
        price: { amount: action.priceGal, currency: "frijolito" },
        holdMs: 800,
        onConfirm: async () => {
          try {
            await decorService.buyDecorItem(ctx.token, ctx.userId, action.itemId);
            const newDecor = { ...action.currentDecor, [action.slotId]: action.itemId };
            await decorService.updateDecoraciones(ctx.token, newDecor);
            await ctx.refreshBalances();
            toast.ok(`Decoración comprada y colocada`);
            worldCards.close();
          } catch { toast.error("Error al comprar decoración"); }
        },
      });
      return true;
    }

    case "settings": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return true;
      const soundOn = typeof window !== "undefined"
        ? localStorage.getItem("sound_effects_enabled") !== "false"
        : true;
      eng.showBubbles(anchor, [
        { icon: "🎚", label: "Calidad", action: { kind: "settings-quality", tier: "auto" } as unknown as HotspotAction },
        { icon: soundOn ? "🔊" : "🔇", label: "Sonido", action: { kind: "settings-sound" } as unknown as HotspotAction },
        { icon: "🔁", label: "Tutorial", action: { kind: "settings-tutorial" } as unknown as HotspotAction },
        { icon: "🚪", label: "Salir", action: { kind: "settings-logout" } as unknown as HotspotAction },
      ], { yOffset: 0.8 });
      return true;
    }

    case "settings-quality": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return true;
      eng.showBubbles(anchor, [
        { icon: "✨", label: "Auto", action: { kind: "settings-quality", tier: "auto" } as unknown as HotspotAction },
        { icon: "🔥", label: "Alta", action: { kind: "settings-quality", tier: "alta" } as unknown as HotspotAction },
        { icon: "⚡", label: "Media", action: { kind: "settings-quality", tier: "media" } as unknown as HotspotAction },
        { icon: "🌿", label: "Ligera", action: { kind: "settings-quality", tier: "ligera" } as unknown as HotspotAction },
      ], { yOffset: 0.8 });
      if (action.tier !== "auto" || !eng) {
        setQualitySetting(action.tier);
        if (action.tier !== "auto") {
          ctx.applyQuality?.(action.tier as import("@/components/world3d/qualityTier").QualityTier);
          toast.ok(`Calidad: ${action.tier}`);
          eng.hideBubbles();
        }
      }
      return true;
    }

    case "settings-sound": {
      if (typeof window === "undefined") return true;
      const current = localStorage.getItem("sound_effects_enabled") !== "false";
      localStorage.setItem("sound_effects_enabled", (!current).toString());
      toast.ok(current ? "Sonido desactivado" : "Sonido activado");
      return true;
    }

    case "settings-tutorial": {
      ctx.onResetTutorial?.();
      toast.ok("Tutorial reiniciado");
      return true;
    }

    case "settings-logout": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) { ctx.logout?.(); return true; }
      worldCards.openConfirm(anchor, {
        title: "Cerrar sesión",
        lines: [],
        price: { amount: 0, currency: "frijolito" },
        holdMs: 800,
        onConfirm: () => { ctx.logout?.(); worldCards.close(); },
      });
      return true;
    }

    case "moon": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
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
      return true;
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
      return true;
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
      return true;
    }

    case "legacy-claim": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "earn": {
      if (action.op === "claim-all") {
        const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
        if (!anchor) return true;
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
        // referral-copy — inline basket-invite (mismo módulo, sin circular)
        routeSantuario({ kind: "basket-invite" } as HotspotAction, ctx);
      }
      return true;
    }

    default:
      return false;
  }
}
