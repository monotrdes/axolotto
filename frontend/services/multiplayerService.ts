/**
 * F4 — Servicio de multiplayer.
 * Cuerpos de endpoint confirmados leyendo multiplayer.py.
 */

import axios from "axios";
import { API_BASE } from "@/lib/api";
import type { Budget } from "@/state/worldState";

function headers(token: string | null) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// POST /multiplayer/register
// Body: {axolotito_id, room_type, boards, budget_gal, loss_limit_pct, profit_limit_pct, play_mode}
export async function register(
  token: string | null,
  axolotitoId: number,
  roomType: "rookie" | "champion",
  boards: number[],
  budget: Budget,
  playMode: "auto" | "manual",
): Promise<{ room_id: number; mensaje: string }> {
  const res = await axios.post(
    `${API_BASE}/multiplayer/register`,
    {
      axolotito_id: axolotitoId,
      room_type: roomType,
      boards,
      budget_gal: budget.budgetGal,
      loss_limit_pct: budget.lossLimitPct,
      profit_limit_pct: budget.profitLimitPct,
      play_mode: playMode,
    },
    { headers: headers(token) },
  );
  return res.data;
}

// POST /multiplayer/solo
// Body: {axolotito_id, board_id, room_key}
export async function solo(
  token: string | null,
  axolotitoId: number,
  boardId: number,
  roomKey: "rookie" | "champion",
): Promise<{ room_id: number }> {
  const res = await axios.post(
    `${API_BASE}/multiplayer/solo`,
    { axolotito_id: axolotitoId, board_id: boardId, room_key: roomKey },
    { headers: headers(token) },
  );
  return res.data;
}

// POST /multiplayer/join-room/{room_id}
// Body: {axolotito_id, boards, budget_gal, loss_limit_pct, profit_limit_pct, password?}
export async function joinRoom(
  token: string | null,
  roomId: number,
  axolotitoId: number,
  boards: number[],
  budget: Budget,
  playMode: "auto" | "manual",
  password?: string,
): Promise<{ room_id: number }> {
  const res = await axios.post(
    `${API_BASE}/multiplayer/join-room/${roomId}`,
    {
      axolotito_id: axolotitoId,
      boards,
      budget_gal: budget.budgetGal,
      loss_limit_pct: budget.lossLimitPct,
      profit_limit_pct: budget.profitLimitPct,
      play_mode: playMode,
      ...(password ? { password } : {}),
    },
    { headers: headers(token) },
  );
  return res.data;
}

// POST /multiplayer/rooms/{room_id}/ready
export async function ready(token: string | null, roomId: number): Promise<void> {
  await axios.post(`${API_BASE}/multiplayer/rooms/${roomId}/ready`, {}, { headers: headers(token) });
}

// POST /multiplayer/rooms/{room_id}/unready
export async function unready(token: string | null, roomId: number): Promise<void> {
  await axios.post(`${API_BASE}/multiplayer/rooms/${roomId}/unready`, {}, { headers: headers(token) });
}

// POST /multiplayer/rooms/{room_id}/kick/{axolotito_id}
export async function kick(token: string | null, roomId: number, axolotitoId: number): Promise<void> {
  await axios.post(`${API_BASE}/multiplayer/rooms/${roomId}/kick/${axolotitoId}`, {}, { headers: headers(token) });
}

// POST /multiplayer/rooms/{room_id}/start-countdown
export async function startCountdown(token: string | null, roomId: number): Promise<void> {
  await axios.post(`${API_BASE}/multiplayer/rooms/${roomId}/start-countdown`, {}, { headers: headers(token) });
}

// POST /multiplayer/settle?axolotito_id=
export async function settle(token: string | null, axolotitoId: number): Promise<unknown> {
  const res = await axios.post(
    `${API_BASE}/multiplayer/settle?axolotito_id=${axolotitoId}`,
    {},
    { headers: headers(token) },
  );
  return res.data;
}

// POST /multiplayer/recall?axolotito_id=
export async function recall(token: string | null, axolotitoId: number): Promise<void> {
  await axios.post(
    `${API_BASE}/multiplayer/recall?axolotito_id=${axolotitoId}`,
    {},
    { headers: headers(token) },
  );
}

// GET /multiplayer/lobby
export async function fetchLobby(): Promise<unknown[]> {
  const res = await axios.get(`${API_BASE}/multiplayer/lobby`);
  return (res.data?.rooms ?? res.data ?? []) as unknown[];
}

// GET /multiplayer/player-rooms
export async function fetchPlayerRooms(): Promise<unknown[]> {
  const res = await axios.get(`${API_BASE}/multiplayer/player-rooms`);
  return (res.data?.rooms ?? res.data ?? []) as unknown[];
}

// POST /game/axolotitos/{id}/feed
export async function feed(token: string | null, axolotitoId: number, type: "pellet" | "shrimp"): Promise<void> {
  await axios.post(
    `${API_BASE}/game/axolotitos/${axolotitoId}/feed`,
    { food_type: type },
    { headers: headers(token) },
  );
}

// POST /game/axolotitos/{id}/sleep
export async function sleep(token: string | null, axolotitoId: number): Promise<void> {
  await axios.post(`${API_BASE}/game/axolotitos/${axolotitoId}/sleep`, {}, { headers: headers(token) });
}

// POST /game/axolotitos/{id}/wake
export async function wake(token: string | null, axolotitoId: number): Promise<void> {
  await axios.post(`${API_BASE}/game/axolotitos/${axolotitoId}/wake`, {}, { headers: headers(token) });
}
