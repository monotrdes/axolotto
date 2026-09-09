/**
 * F4 — Cenote de las Salas.
 * Extensión sur de la Pirámide (z 1.5…5.5) que reemplaza buildSalas3D.
 * API: attachEngine / setDraftMode / setDraft / setAxolotitos / setBoards /
 *       setRooms / setLobbyState / dispose
 */

import * as THREE from "three";
import { AxolotitoBillboard } from "./AxolotitoBillboard";
import {
  PAL,
  box,
  flat,
  ellipseShape,
  textPlane,
  sign,
  rand,
} from "./paperPrimitives";
import { mark } from "./hotspots";
import type { HotspotAction } from "./hotspots";
import type { ThreeWorldEngine } from "./ThreeWorldEngine";
import type { AxolotitoData } from "@/types/axolotito";
import type { PlayDraft } from "@/state/worldState";
import { maxBoards, ROOM_COST, CPU_MULTIPLIERS } from "@/lib/playRules";

// ── Tipos locales de sala ──────────────────────────────────────────────────────

export interface LobbyRoom {
  id: number;
  name: string;
  host_name?: string;
  buy_in_frj?: number;
  max_players?: number;
  current_players?: number;
  has_password?: boolean;
}

export interface LobbyState {
  roomId: number;
  name: string;
  players: { axolotitoId: number; name: string; ready: boolean }[];
  isHost: boolean;
  myAxolotitoId?: number;
  countdownSeconds?: number;
}

// ── Constantes de layout ───────────────────────────────────────────────────────

const FLOOR = 0.012; // Y del suelo (igual que Pirámide TOP + 0.012)
const CEN_Z = 3.2;   // Centro del cenote
const MESA_Z = 3.6;

// ── Helpers internos ───────────────────────────────────────────────────────────

function clearGroup(g: THREE.Group) {
  while (g.children.length) {
    const c = g.children[0];
    g.remove(c);
    if ((c as THREE.Mesh).geometry) (c as THREE.Mesh).geometry.dispose();
  }
}

function poolShape(rx: number, rz: number): THREE.Shape {
  return ellipseShape(rx, rz);
}


// ── Clase pública ──────────────────────────────────────────────────────────────

export class CenoteScene3D {
  readonly group = new THREE.Group();
  readonly hotspots: THREE.Object3D[] = [];
  readonly stallFocus: Record<string, { x: number; z: number; zoom: number }> = {
    cenote: { x: 0, z: CEN_Z, zoom: 0.55 },
    "mesa-partida": { x: 0, z: MESA_Z, zoom: 0.62 },
  };

  private engine: ThreeWorldEngine | null = null;
  private axolotitos: AxolotitoData[] = [];
  private boards: { id: number; name: string; card_ids: number[] }[] = [];
  private draft: PlayDraft = { boardIds: [] };
  private draftMode = false;

  // Subgrupos
  private axoGroup = new THREE.Group();
  private boardGroup = new THREE.Group();
  private roomGroup = new THREE.Group();
  private mesaGroup = new THREE.Group();
  private gritGroup = new THREE.Group();
  private pozaGroup = new THREE.Group();

  // Billboard del axo elegido (para step-forward)
  private pickedAxoBill: AxolotitoBillboard | null = null;

  // Billboard "gritón" NPC
  private gritBill: AxolotitoBillboard | null = null;

  // Pool emissive meshes para el brillo de sala elegida
  private poolMeshes: Record<"rookie" | "champion", THREE.Mesh | null> = { rookie: null, champion: null };

  // Countdown label en la mesa
  private mesaLabel: THREE.Mesh | null = null;
  private countdownInterval: ReturnType<typeof setInterval> | null = null;
  private countdownSeconds = 0;

  // Lanchitas (máx 6)
  private lanchitas: THREE.Group[] = [];

  // Billboards de la sala lobby
  private lobbyBills: AxolotitoBillboard[] = [];

  constructor() {
    this.group.add(this.axoGroup);
    this.group.add(this.boardGroup);
    this.group.add(this.roomGroup);
    this.group.add(this.mesaGroup);
    this.group.add(this.gritGroup);
    this.group.add(this.pozaGroup);

    this._buildBase();
    this._buildPozas();
    this._buildGriton();
    this._buildMesa();
  }

  // ── API pública ───────────────────────────────────────────────────────────────

  attachEngine(engine: ThreeWorldEngine): void {
    this.engine = engine;
  }

  setDraftMode(on: boolean): void {
    this.draftMode = on;
    if (on) {
      this._rebuildAxoRow();
      this._rebuildBoardRow();
    }
  }

  setDraft(draft: PlayDraft): void {
    this.draft = draft;
    this._rebuildAxoRow();
    this._rebuildBoardRow();
    this._updatePozaBrillo();
    if (draft.mode === "cpu") this._showMultiplierBubbles();
  }

  setAxolotitos(axos: AxolotitoData[]): void {
    this.axolotitos = axos.filter((a) => !a.isEgg);
    if (this.draftMode) this._rebuildAxoRow();
  }

  setBoards(boards: { id: number; name: string; card_ids: number[] }[]): void {
    this.boards = boards;
    if (this.draftMode) this._rebuildBoardRow();
  }

  setRooms(lobby: LobbyRoom[], playerRooms: LobbyRoom[]): void {
    this._rebuildLanchitas([...lobby, ...playerRooms]);
  }

  setLobbyState(lobbyState: LobbyState | null): void {
    this._rebuildMesaPlayers(lobbyState);
    if (lobbyState?.countdownSeconds) {
      this._startCountdown(lobbyState.countdownSeconds);
    } else {
      this._stopCountdown();
    }
  }

  dispose(): void {
    this._stopCountdown();
    clearGroup(this.axoGroup);
    clearGroup(this.boardGroup);
    clearGroup(this.roomGroup);
    clearGroup(this.mesaGroup);
    clearGroup(this.gritGroup);
    clearGroup(this.pozaGroup);
    this.hotspots.length = 0;
  }

  /** F5: el Object3D de la mesa para anclar el DOM de partida. */
  getMesaObject(): THREE.Object3D {
    return this.mesaGroup;
  }

  // ── F5: oponentes en 3D durante la partida ───────────────────────────────────

  /** GameSeat describe a un jugador/bot en la mesa de partida. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setTable(seats: { axoId: number | string; name: string; isBot: boolean; dna?: any; marks?: number }[]): void {
    this._rebuildGameSeats(seats);
  }

  /** Actualiza el contador de marcas de un jugador en su silla (n/16). */
  setMarks(axoId: number | string, n: number): void {
    const key = String(axoId);
    const bill = this.gameSeatBills.get(key);
    if (!bill) return;
    // Regenerar el sign solo si cambió
    const prev = this.gameSeatMarks.get(key) ?? -1;
    if (prev === n) return;
    this.gameSeatMarks.set(key, n);
    const existing = this.gameSeatSigns.get(key);
    if (existing) this.mesaGroup.remove(existing);
    const s = sign(`${n}/16`, 0.09, 0xfff7ec, "#1a1a1a");
    const pos = bill.position;
    s.position.set(pos.x, pos.y + 0.8, pos.z);
    this.mesaGroup.add(s);
    this.gameSeatSigns.set(key, s);
  }

  /** Flota un emoji sobre la silla del jugador por 1.2 s. */
  reactAt(axoId: number | string, emoji: string): void {
    const bill = this.gameSeatBills.get(String(axoId));
    if (!bill || !this.engine) return;
    const tp = textPlane(emoji, 0.18, "#fff7ec");
    const pos = bill.position;
    tp.position.set(pos.x, pos.y + 1.0, pos.z);
    this.mesaGroup.add(tp);
    const start = performance.now();
    const ttl = 1200;
    const tick = () => {
      const elapsed = performance.now() - start;
      if (elapsed >= ttl) {
        this.mesaGroup.remove(tp);
        return;
      }
      tp.position.y = pos.y + 1.0 + (elapsed / ttl) * 0.4;
      (tp.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - elapsed / ttl);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /** Muestra/oculta el emoji del Gritón (carta actual) en el centro de la mesa. */
  setGriton(cardEmoji: string | null): void {
    if (this.gritonLabel) { this.mesaGroup.remove(this.gritonLabel); this.gritonLabel = null; }
    if (!cardEmoji) return;
    const tp = textPlane(cardEmoji, 0.22, "#fff7ec");
    tp.position.set(0, FLOOR + 0.55, MESA_Z);
    this.mesaGroup.add(tp);
    this.gritonLabel = tp;
  }

  // Mapas de billboards y signs para F5
  private gameSeatBills = new Map<string, AxolotitoBillboard>();
  private gameSeatMarks = new Map<string, number>();
  private gameSeatSigns = new Map<string, THREE.Object3D>();
  private gameSeatList: AxolotitoBillboard[] = [];
  private gritonLabel: THREE.Object3D | null = null;

  private _rebuildGameSeats(seats: { axoId: number | string; name: string; isBot: boolean; dna?: Record<string, unknown>; marks?: number }[]): void {
    // Limpiar billboards de partida previos
    for (const b of this.gameSeatList) {
      this.mesaGroup.remove(b);
    }
    this.gameSeatList = [];
    for (const s of this.gameSeatSigns.values()) this.mesaGroup.remove(s);
    this.gameSeatSigns.clear();
    this.gameSeatBills.clear();
    this.gameSeatMarks.clear();

    const n = Math.min(seats.length, 6);
    for (let i = 0; i < n; i++) {
      const seat = seats[i];
      const angle = ((Math.PI * 2) / Math.max(n, 2)) * i;
      const r = 1.15;
      const key = String(seat.axoId);

      const bill = new AxolotitoBillboard(
        seat.isBot
          ? { skinColor: "robot", seed: typeof seat.axoId === "number" ? seat.axoId % 9973 : 0 }
          : {
              skinColor: (seat.dna as { skinColor?: string } | undefined)?.skinColor,
              seed: typeof seat.axoId === "number" ? seat.axoId % 9973 : 0,
            },
        0.6,
      );
      bill.position.set(Math.cos(angle) * r, FLOOR + 0.5, MESA_Z + Math.sin(angle) * r * 0.7);

      // Letrero de nombre
      const nameSign = sign(seat.name.slice(0, 10), 0.08, 0xfff7ec, seat.isBot ? "#3a3a4e" : "#1a1a3e");
      nameSign.position.set(0, 0.72, 0);
      bill.add(nameSign);

      if (seat.isBot) {
        const robotBadge = textPlane("🤖", 0.12, "#fff7ec");
        robotBadge.position.set(0, 0.9, 0);
        bill.add(robotBadge);
      }

      this.mesaGroup.add(bill);
      this.gameSeatBills.set(key, bill);
      this.gameSeatList.push(bill);

      if (seat.marks !== undefined) {
        this.setMarks(seat.axoId, seat.marks);
      }
    }
  }

  // ── Construcción base ────────────────────────────────────────────────────────

  private _buildBase(): void {
    // Plaza ampliada sur (z 1.5…5.5)
    const plaza = flat(
      (() => {
        const s = new THREE.Shape();
        s.moveTo(-3.2, 1.5);
        s.lineTo(3.2, 1.5);
        s.lineTo(3.2, 5.5);
        s.lineTo(-3.2, 5.5);
        s.closePath();
        return s;
      })(),
      PAL.crema,
      1,
    );
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = FLOOR - 0.001;
    this.group.add(plaza);

    // Adoquines decorativos
    for (let i = 0; i < 12; i++) {
      const stone = flat(
        (() => {
          const s = new THREE.Shape();
          const w = rand(0.18, 0.32);
          const d = rand(0.12, 0.22);
          s.moveTo(-w / 2, -d / 2);
          s.lineTo(w / 2, -d / 2);
          s.lineTo(w / 2, d / 2);
          s.lineTo(-w / 2, d / 2);
          s.closePath();
          return s;
        })(),
        PAL.arena,
      );
      stone.rotation.x = -Math.PI / 2;
      stone.rotation.z = rand(0, Math.PI);
      stone.position.set(rand(-2.8, 2.8), FLOOR, rand(1.8, 5.0));
      this.group.add(stone);
    }
  }

  // ── Pozas (rookie / champion) ─────────────────────────────────────────────────

  private _buildPozas(): void {
    clearGroup(this.pozaGroup);

    const POOLS: Array<{ key: "rookie" | "champion"; x: number; z: number; color: number; label: string; frj: number }> = [
      { key: "rookie", x: -1.2, z: CEN_Z - 0.2, color: 0x081c33, label: "🌊 CHARCO\nDE NOVATOS\n10 FRJ/tabla", frj: ROOM_COST.rookie },
      { key: "champion", x: 1.2, z: CEN_Z - 0.2, color: 0x0c0c22, label: "🔥 FOSA DEL\nCAMPEÓN\n50 FRJ/tabla", frj: ROOM_COST.champion },
    ];

    for (const p of POOLS) {
      const pool = new THREE.Mesh(
        new THREE.ShapeGeometry(poolShape(0.7, 0.38)),
        new THREE.MeshBasicMaterial({ color: p.color, side: THREE.DoubleSide }),
      );
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(p.x, FLOOR + 0.01, p.z);
      mark(pool, { kind: "room", room: p.key } as HotspotAction & { kind: "room"; room: "rookie" | "champion" });
      this.hotspots.push(pool);
      this.pozaGroup.add(pool);
      this.poolMeshes[p.key] = pool;

      // Letrero
      const lbl = sign(p.label, 0.13, 0xfff7ec, "#1a1a3e");
      lbl.position.set(p.x, FLOOR + 0.38, p.z - 0.55);
      this.pozaGroup.add(lbl);
    }
  }

  private _updatePozaBrillo(): void {
    const chosen = this.draft.room;
    for (const key of ["rookie", "champion"] as const) {
      const m = this.poolMeshes[key];
      if (!m) continue;
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.set(chosen === key ? 0x0a3a6e : key === "rookie" ? 0x081c33 : 0x0c0c22);
    }
  }

  private _showMultiplierBubbles(): void {
    const eng = this.engine;
    if (!eng || !this.draft.room) return;
    const poza = this.poolMeshes[this.draft.room];
    if (!poza) return;
    eng.showBubbles(
      poza,
      CPU_MULTIPLIERS.map((v) => ({
        icon: `×${v}`,
        label: `×${v}`,
        action: { kind: "multiplier", value: v } as unknown as HotspotAction,
      })),
      { yOffset: 0.6, ttlMs: 8000 },
    );
  }

  // ── Gritón NPC ────────────────────────────────────────────────────────────────

  private _buildGriton(): void {
    clearGroup(this.gritGroup);

    // Billboard genérico (seed fija 777)
    const bill = new AxolotitoBillboard(
      { skinColor: "pink", seed: 777 },
      0.8,
    );
    bill.position.set(0, FLOOR + 0.1, CEN_Z + 0.9);
    mark(bill, { kind: "mode-menu" } as unknown as HotspotAction);
    this.hotspots.push(bill);
    this.gritGroup.add(bill);
    this.gritBill = bill;

    // Letrero
    const lbl = sign("¿Cómo jugamos?", 0.13, 0xfff7ec, "#3d0099");
    lbl.position.set(0, FLOOR + 0.85, CEN_Z + 0.9);
    this.gritGroup.add(lbl);
  }

  // ── Mesa de partida ───────────────────────────────────────────────────────────

  private _buildMesa(): void {
    clearGroup(this.mesaGroup);
    this.lobbyBills = [];

    // Mesa redonda
    const top = flat(ellipseShape(0.8, 0.65), PAL.amarillo);
    top.rotation.x = -Math.PI / 2;
    top.position.set(0, FLOOR + 0.42, MESA_Z);
    this.mesaGroup.add(top);

    const leg = box(0.12, 0.42, 0.12, PAL.arena);
    leg.position.set(0, FLOOR + 0.21, MESA_Z);
    this.mesaGroup.add(leg);

    // Sillas (placeholder: 6 posiciones en círculo)
    for (let i = 0; i < 6; i++) {
      const angle = ((Math.PI * 2) / 6) * i;
      const r = 1.1;
      const chair = box(0.3, 0.08, 0.3, PAL.crema);
      chair.position.set(Math.cos(angle) * r, FLOOR + 0.26, MESA_Z + Math.sin(angle) * r * 0.7);
      this.mesaGroup.add(chair);
    }

    // Label del countdown (se regenera en _updateCountdownLabel)
    this._updateCountdownLabel("");
  }

  private _updateCountdownLabel(text: string): void {
    if (this.mesaLabel) {
      this.mesaGroup.remove(this.mesaLabel);
      this.mesaLabel = null;
    }
    if (!text) return;
    const lbl = textPlane(text, 0.14, "#fff7ec");
    lbl.position.set(0, FLOOR + 0.65, MESA_Z);
    this.mesaGroup.add(lbl);
    this.mesaLabel = lbl;
  }

  private _rebuildMesaPlayers(lobbyState: LobbyState | null): void {
    // Limpiar billboards de lobby previos
    for (const b of this.lobbyBills) {
      this.mesaGroup.remove(b);
      this.hotspots.splice(this.hotspots.indexOf(b), 1);
    }
    this.lobbyBills = [];

    if (!lobbyState) return;

    const { players, isHost, myAxolotitoId, roomId } = lobbyState;
    players.slice(0, 6).forEach((p, i) => {
      const angle = ((Math.PI * 2) / 6) * i;
      const r = 1.1;
      const isMine = p.axolotitoId === myAxolotitoId;

      const bill = new AxolotitoBillboard(
        { seed: p.axolotitoId % 9973 },
        0.65,
      );
      bill.position.set(Math.cos(angle) * r, FLOOR + 0.5, MESA_Z + Math.sin(angle) * r * 0.7);

      // Letrero de estado
      const statusSign = sign(p.ready ? "✅" : "⏳", 0.09, 0xfff7ec, "#1a1a1a");
      statusSign.position.set(0, 0.7, 0);
      bill.add(statusSign);

      let action: HotspotAction;
      if (isMine) {
        action = { kind: "lobby-self", ready: p.ready, roomId } as unknown as HotspotAction;
      } else if (isHost) {
        action = { kind: "lobby-kick", axolotitoId: p.axolotitoId, roomId } as unknown as HotspotAction;
      } else {
        action = { kind: "empty" };
      }
      mark(bill, action);
      this.hotspots.push(bill);
      this.mesaGroup.add(bill);
      this.lobbyBills.push(bill);
    });

    // Botón de inicio (solo anfitrión, en la mesa)
    if (isHost) {
      const startBtn = sign("Iniciar cuenta", 0.11, 0xfff7ec, "#1a3a1a");
      startBtn.position.set(0, FLOOR + 0.72, MESA_Z);
      mark(startBtn, { kind: "lobby-start", roomId } as unknown as HotspotAction);
      this.hotspots.push(startBtn);
      this.mesaGroup.add(startBtn);
    }
  }

  private _startCountdown(seconds: number): void {
    this._stopCountdown();
    this.countdownSeconds = seconds;
    this._updateCountdownLabel(`⏱ ${this.countdownSeconds}s`);
    this.countdownInterval = setInterval(() => {
      this.countdownSeconds--;
      if (this.countdownSeconds <= 0) {
        this._stopCountdown();
        this._updateCountdownLabel("¡Iniciando!");
      } else {
        this._updateCountdownLabel(`⏱ ${this.countdownSeconds}s`);
      }
    }, 1000);
  }

  private _stopCountdown(): void {
    if (this.countdownInterval !== null) {
      clearInterval(this.countdownInterval);
      this.countdownInterval = null;
    }
  }

  // ── Lanchitas hosteadas ──────────────────────────────────────────────────────

  private _rebuildLanchitas(rooms: LobbyRoom[]): void {
    for (const l of this.lanchitas) {
      this.roomGroup.remove(l);
    }
    // Remove old lanchitas from hotspots
    this.lanchitas.forEach((l) => {
      const idx = this.hotspots.indexOf(l);
      if (idx >= 0) this.hotspots.splice(idx, 1);
    });
    this.lanchitas = [];

    const shown = rooms.slice(0, 6);
    shown.forEach((room, i) => {
      const g = new THREE.Group();
      const angle = ((Math.PI * 2) / 6) * i;
      const r = 2.6;
      g.position.set(Math.cos(angle) * r, FLOOR, CEN_Z + Math.sin(angle) * r * 0.65);

      // Casco de la lanchita
      const hull = box(0.55, 0.12, 0.28, PAL.rosa);
      hull.position.y = 0.06;
      g.add(hull);

      // Letrero
      const cur = room.current_players ?? 0;
      const max = room.max_players ?? 4;
      const fee = room.buy_in_frj ?? 0;
      const lock = room.has_password ? "🔒" : "";
      const lbl = sign(`${room.name}\n${cur}/${max} · ${fee}FRJ ${lock}`, 0.09, 0xfff7ec, "#1a1a3e");
      lbl.position.set(0, 0.38, 0);
      g.add(lbl);

      mark(g, { kind: "hosted-room", roomId: room.id, op: "join" } as unknown as HotspotAction);
      this.hotspots.push(g);
      this.roomGroup.add(g);
      this.lanchitas.push(g);
    });
  }

  // ── Fila de Axolotitos en draft ───────────────────────────────────────────────

  private _rebuildAxoRow(): void {
    clearGroup(this.axoGroup);
    this.pickedAxoBill = null;
    if (!this.draftMode || this.axolotitos.length === 0) return;

    const axos = this.axolotitos;
    const n = axos.length;
    const spacing = Math.min(1.0, 5.0 / Math.max(n, 1));

    axos.forEach((axo, i) => {
      const x = -((n - 1) * spacing) / 2 + i * spacing;
      const axoNumId = Number(axo.id);
      const isPicked = axoNumId === this.draft.axoId;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const axoState: string = (axo as any).status ?? axo.state ?? "idle";
      const isUnavailable = axoState !== "idle";

      const bill = new AxolotitoBillboard(
        {
          skinColor: axo.skinColor,
          seed: axoNumId % 9973,
          gillType: axo.gillType,
          eyeType: axo.eyeType,
          mouthType: axo.mouthType,
          tailType: axo.tailType,
          foreheadType: axo.foreheadType,
          limbType: axo.limbType,
        },
        0.7,
      );
      bill.position.set(x, FLOOR + 0.1, 4.6 + (isPicked ? -0.2 : 0));

      // Estado visual: letrero según estado
      let statusText = "";
      if (isPicked) statusText = "✓";
      else if (axoState === "sleeping") statusText = "💤";
      else if (axoState === "playing" || axoState === "playing_manual") statusText = "🎮";
      else if (axoState === "waiting_settlement") statusText = "⏳";

      if (statusText) {
        const lbl = sign(statusText, 0.1, 0xfff7ec, "#1a1a1a");
        lbl.position.set(0, 0.75, 0);
        bill.add(lbl);
      }

      if (!isUnavailable) {
        mark(bill, { kind: "axo", axoId: axoNumId, op: "pick" });
        this.hotspots.push(bill);
      } else {
        mark(bill, { kind: "axo-unavailable", axoId: axoNumId, axoState });
        this.hotspots.push(bill);
      }

      this.axoGroup.add(bill);
      if (isPicked) this.pickedAxoBill = bill;
    });
  }

  // ── Mesa de tablitas ──────────────────────────────────────────────────────────

  private _rebuildBoardRow(): void {
    clearGroup(this.boardGroup);
    if (!this.draftMode) return;

    const boards = this.boards;
    if (boards.length === 0) {
      const lbl = sign("Crea una tabla\nen tu mochila", 0.12, 0xfff7ec, "#2a1a00");
      lbl.position.set(0, FLOOR + 0.5, 5.1);
      mark(lbl, { kind: "focus-mochila" } as unknown as HotspotAction);
      this.hotspots.push(lbl);
      this.boardGroup.add(lbl);
      return;
    }

    const limit = maxBoards(this.draft.mode);
    const n = boards.length;
    const spacing = Math.min(0.9, 4.5 / Math.max(n, 1));

    boards.forEach((board, i) => {
      const x = -((n - 1) * spacing) / 2 + i * spacing;
      const isPicked = this.draft.boardIds.includes(board.id);

      // Tablita (caja pequeña)
      const tile = box(0.38, 0.05, 0.32, isPicked ? PAL.teal : PAL.crema, isPicked ? PAL.teal : 0);
      tile.position.set(x, FLOOR + 0.27, 5.2);

      // Ficha encima si está elegida
      if (isPicked) {
        const chip = box(0.08, 0.04, 0.08, PAL.amarillo, PAL.amarillo);
        chip.position.set(x, FLOOR + 0.32, 5.2);
        this.boardGroup.add(chip);
      }

      // Nombre
      const lbl = sign(board.name.slice(0, 8), 0.085, 0xfff7ec, "#0a2a3a");
      lbl.position.set(x, FLOOR + 0.48, 5.2);
      this.boardGroup.add(lbl);

      const op = isPicked ? "unpick" : (this.draft.boardIds.length < limit ? "pick" : "noop");
      mark(tile, { kind: "board", boardId: board.id, op } as unknown as HotspotAction);
      this.hotspots.push(tile);
      this.boardGroup.add(tile);
    });
  }

  // ── Update loop (billboards) ──────────────────────────────────────────────────

  readonly animate: (t: number, dt: number) => void = (t, dt) => {
    for (const b of this.lobbyBills) b.update(t, dt);
    if (this.gritBill) this.gritBill.update(t, dt);

    // Billboards del axoGroup
    this.axoGroup.children.forEach((c) => {
      if (c instanceof AxolotitoBillboard) c.update(t, dt);
    });

    // F5: billboards de partida activa
    for (const b of this.gameSeatList) b.update(t, dt);
  };
}
