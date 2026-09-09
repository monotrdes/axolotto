/**
 * Rutas de la Pirámide (Altar VIP, Podio, Gashapons).
 * Solo mover código de hotspotRouter.ts — sin cambios semánticos (F7).
 */
import axios from "axios";
import { API_BASE } from "@/lib/api";
import type { HotspotAction } from "@/components/world3d/hotspots";
import type { RouterCtx, GashaponRollResult } from "@/components/play/hotspotRouter";
import { VIP_PRESENTATION } from "@/lib/vip";
import type { VipTier } from "@/lib/vip";
import * as vipService from "@/services/vipService";
import { TIER_CONFIG, TRIPLE_COST } from "@/components/gashapon/tierConfig";

export function routePiramide(action: HotspotAction, ctx: RouterCtx): boolean {
  const { toast, canvas, worldCards } = ctx;

  switch (action.kind) {
    case "vip": {
      if (!ctx.shopEnabled) { toast.info("VIP no disponible en este momento."); return true; }
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return true;
      void (async () => {
        try {
          const vipStatus = await vipService.fetchVipStatusAPI(ctx.token);
          if (vipStatus?.is_vip) {
            const autoRenewOn = vipStatus.vip_auto_renew ?? false;
            eng.showBubbles(anchor, [
              { icon: "🎁", label: "Reclamar FRJ", action: { kind: "vip-claim-daily" } as unknown as HotspotAction },
              { icon: "⬆️", label: "Mejorar", action: { kind: "vip-status" } as unknown as HotspotAction },
              { icon: autoRenewOn ? "🔁" : "⏹️", label: autoRenewOn ? "Auto-renueva" : "Auto-renov", action: { kind: "vip-auto-renew", currentlyEnabled: autoRenewOn } as unknown as HotspotAction },
              { icon: "ℹ️", label: "Estado", action: { kind: "vip-status" } as unknown as HotspotAction },
            ], { yOffset: 0.8 });
          } else {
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
      return true;
    }

    case "vip-claim-daily": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "vip-upgrade": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "vip-auto-renew": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "vip-status": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "podium-rank": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "podium": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return true;
      eng.showBubbles(anchor, [
        { icon: "🏆", label: "Nivel", action: { kind: "podium-rank", rankType: "level" } as unknown as HotspotAction },
        { icon: "🧩", label: "Tablas", action: { kind: "podium-rank", rankType: "wins" } as unknown as HotspotAction },
        { icon: "🔥", label: "Racha", action: { kind: "podium-rank", rankType: "streak" } as unknown as HotspotAction },
      ], { yOffset: 0.7 });
      return true;
    }

    case "gashapon": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return true;
      const cfg = TIER_CONFIG[action.tier];
      eng.showBubbles(anchor, [
        { icon: "🎰", label: `Tirar ${cfg.cost} FRJ`, action: { kind: "gashapon-roll", tier: action.tier } as unknown as HotspotAction },
        { icon: "🎲", label: `Triple ${TRIPLE_COST} FRJ`, action: { kind: "gashapon-triple", tier: action.tier } as unknown as HotspotAction },
        { icon: "📊", label: "Odds / Pity", action: { kind: "gashapon-odds", tier: action.tier } as unknown as HotspotAction },
      ], { yOffset: 0.7 });
      return true;
    }

    case "gashapon-roll": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "gashapon-triple": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    case "gashapon-odds": {
      const anchor = canvas?.lastHit?.() ?? canvas?.engine?.()?.camera.position.clone();
      if (!anchor) return true;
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
      return true;
    }

    default:
      return false;
  }
}
