/**
 * Rutas del Cenote (salas, modo, pre-partida, lobby).
 * Solo mover código de hotspotRouter.ts — sin cambios semánticos (F7).
 */
import type { HotspotAction } from "@/components/world3d/hotspots";
import type { RouterCtx } from "@/components/play/hotspotRouter";
import * as multiplayerService from "@/services/multiplayerService";
import { draftReady } from "@/lib/playRules";

export function routeCenote(action: HotspotAction, ctx: RouterCtx): boolean {
  const { toast, canvas, dispatch, state } = ctx;

  switch (action.kind) {
    case "salas":
      dispatch({ type: "FOCUS", focus: { kind: "spot", area: "piramide", id: "cenote" } });
      canvas?.setDraftMode?.(true);
      return true;

    case "mesa":
      ctx.abrirHosting(null);
      return true;

    case "play": {
      if (state.game) {
        dispatch({ type: "FOCUS", focus: { kind: "spot", area: "piramide", id: "mesa-partida" } });
        return true;
      }
      const isCenote = state.focus.kind === "spot" && state.focus.id === "cenote";
      if (!isCenote) {
        dispatch({ type: "FOCUS", focus: { kind: "spot", area: "piramide", id: "cenote" } });
        canvas?.setDraftMode?.(true);
        return true;
      }
      const msg = draftReady(state.draft);
      if (msg) {
        toast.info(msg);
        return true;
      }
      void _enterGame(ctx);
      return true;
    }

    case "axo": {
      dispatch({ type: "DRAFT_SET", patch: { axoId: Number(action.axoId) } });
      return true;
    }

    case "axo-unavailable": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return true;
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
      return true;
    }

    case "mode-menu": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return true;
      const paidOk = ctx.paidEntriesEnabled !== false;
      eng.showBubbles(anchor, [
        { icon: "🤖", label: "Contra CPU", action: { kind: "set-mode", mode: "cpu" } as unknown as HotspotAction },
        { icon: "🎤", label: "En vivo", action: { kind: "set-mode", mode: "solo" } as unknown as HotspotAction, disabled: !paidOk },
        { icon: "🎲", label: "Multi auto", action: { kind: "set-mode", mode: "multi-auto" } as unknown as HotspotAction, disabled: !paidOk },
        { icon: "🕹️", label: "Multi manual", action: { kind: "set-mode", mode: "multi-manual" } as unknown as HotspotAction, disabled: !paidOk },
        { icon: "🏠", label: "Hostear", action: { kind: "set-mode", mode: "hosted-host" } as unknown as HotspotAction, disabled: !paidOk },
      ], { yOffset: 0.9 });
      return true;
    }

    case "room": {
      dispatch({ type: "DRAFT_SET", patch: { room: action.room } });
      return true;
    }

    case "multiplier": {
      dispatch({ type: "DRAFT_SET", patch: { multiplier: action.value } as Partial<import("@/state/worldState").PlayDraft> });
      return true;
    }

    case "hosted-room": {
      const { roomId } = action;
      const d = state.draft;
      if (!d.axoId || d.boardIds.length === 0) {
        toast.info("Elige tu Axolotito y tablita antes de unirte");
        return true;
      }
      if (!d.budget) {
        dispatch({
          type: "OPEN_SHEET",
          sheet: {
            kind: "budget",
            onSubmit: (budget) => {
              dispatch({ type: "DRAFT_SET", patch: { budget, hostedRoomId: roomId, mode: "hosted" } });
              void _joinHostedRoom(ctx, roomId, budget);
            },
          },
        });
        return true;
      }
      void _joinHostedRoom(ctx, roomId, d.budget);
      return true;
    }

    case "lobby-self": {
      const eng = canvas?.engine?.();
      const anchor = canvas?.lastHit?.();
      if (!eng || !anchor) return true;
      const { ready, roomId } = action;
      eng.showBubbles(anchor, [
        {
          icon: ready ? "↩" : "✅",
          label: ready ? "No listo" : "Listo",
          action: { kind: "lobby-toggle-ready", ready, roomId } as unknown as HotspotAction,
        },
        { icon: "🚪", label: "Salir", action: { kind: "lobby-leave", roomId } as unknown as HotspotAction },
      ]);
      return true;
    }

    case "lobby-kick": {
      void (async () => {
        try {
          await multiplayerService.kick(ctx.token, action.roomId, action.axolotitoId);
          toast.ok("Jugador expulsado");
        } catch { toast.error("Error al expulsar"); }
      })();
      return true;
    }

    case "lobby-start": {
      void (async () => {
        try {
          await multiplayerService.startCountdown(ctx.token, action.roomId);
          toast.ok("¡Cuenta regresiva iniciada!");
        } catch { toast.error("Error al iniciar cuenta"); }
      })();
      return true;
    }

    case "focus-mochila": {
      dispatch({ type: "FOCUS", focus: { kind: "spot", area: "santuario", id: "mochila" } });
      return true;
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
        return true;
      }
      dispatch({
        type: "DRAFT_SET",
        patch: {
          mode: modeMap[action.mode],
          playMode: playModeMap[action.mode],
          boardIds: [],
          room: undefined,
        },
      });
      return true;
    }

    case "lobby-toggle-ready": {
      const fn = action.ready ? multiplayerService.unready : multiplayerService.ready;
      void (async () => {
        try {
          await fn(ctx.token, action.roomId);
        } catch { toast.error("Error al actualizar estado"); }
      })();
      return true;
    }

    case "lobby-leave": {
      dispatch({ type: "SET_GAME", game: null });
      return true;
    }

    case "axo-feed": {
      void (async () => {
        try {
          await multiplayerService.feed(ctx.token, Number(action.axoId), action.food);
          toast.ok("Axolotito alimentado");
          await ctx.refreshBalances();
        } catch { toast.error("Error al alimentar"); }
      })();
      return true;
    }

    case "axo-sleep": {
      void (async () => {
        try {
          await multiplayerService.sleep(ctx.token, Number(action.axoId));
          toast.ok("Axolotito durmiendo");
        } catch { toast.error("Error al dormir"); }
      })();
      return true;
    }

    case "axo-wake": {
      void (async () => {
        try {
          await multiplayerService.wake(ctx.token, Number(action.axoId));
          toast.ok("Axolotito despertado");
        } catch { toast.error("Error al despertar"); }
      })();
      return true;
    }

    case "axo-settle": {
      void (async () => {
        try {
          await multiplayerService.settle(ctx.token, Number(action.axoId));
          toast.ok("Sesión liquidada");
          await ctx.refreshBalances();
        } catch { toast.error("Error al liquidar"); }
      })();
      return true;
    }

    case "axo-recall": {
      void (async () => {
        try {
          await multiplayerService.recall(ctx.token, Number(action.axoId));
          toast.ok("Recuperación solicitada");
        } catch { toast.error("Error al recuperar"); }
      })();
      return true;
    }

    default:
      return false;
  }
}

// ── helpers de flujo de partida ────────────────────────────────────────────────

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
