"use client";

/**
 * F4 — Poll de lobby + player-rooms cada 5 s.
 * Solo activo cuando focus.id === "cenote" o game.kind === "lobby".
 */

import { useEffect, useRef, useCallback } from "react";
import type { WorldState, WorldAction } from "@/state/worldState";
import type { Dispatch } from "react";
import * as multiplayerService from "@/services/multiplayerService";
import type { LobbyRoom, LobbyState } from "@/components/world3d/CenoteScene3D";

export interface LobbyCallbacks {
  setRooms: (lobby: LobbyRoom[], playerRooms: LobbyRoom[]) => void;
  setLobbyState: (s: LobbyState | null) => void;
}

export function useLobby(
  state: WorldState,
  dispatch: Dispatch<WorldAction>,
  token: string | null,
  callbacks: LobbyCallbacks,
) {
  const active =
    (state.focus.kind === "spot" && state.focus.id === "cenote") ||
    state.game?.kind === "lobby";

  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelRef = useRef(false);

  const poll = useCallback(async () => {
    if (cancelRef.current) return;
    try {
      const [lobby, playerRooms] = await Promise.all([
        multiplayerService.fetchLobby(),
        multiplayerService.fetchPlayerRooms(),
      ]);
      cbRef.current.setRooms(lobby as LobbyRoom[], playerRooms as LobbyRoom[]);

      // Si hay game.kind==='lobby', verificar si la sala transitó a 'playing'
      if (state.game?.kind === "lobby") {
        const roomId = (state.game as { kind: "lobby"; roomId: number }).roomId;
        const all = [...(lobby as LobbyRoom[]), ...(playerRooms as LobbyRoom[])];
        const found = all.find((r) => r.id === roomId);
        if (!found) {
          // Sala ya no está en waiting → transitó a playing
          const game = state.game as { kind: "lobby"; axoId: number; roomId: number; isHost: boolean };
          dispatch({
            type: "SET_GAME",
            game: {
              kind: "multi",
              axoId: game.axoId,
              roomId: game.roomId,
              playMode: "auto",
            },
          });
        }
      }
    } catch {
      // ignorar errores de red
    } finally {
      if (!cancelRef.current) {
        pollRef.current = setTimeout(poll, 5000);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, state.game?.kind, dispatch]);

  useEffect(() => {
    if (!active || !token) return;
    cancelRef.current = false;
    void poll();
    return () => {
      cancelRef.current = true;
      if (pollRef.current) clearTimeout(pollRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, token]);
}
