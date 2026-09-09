/**
 * F3 — Petate de la Mochila diegética en el Santuario.
 *
 * Tapete de palma al este de la sala (x≈2.4, z≈2.4 en coords locales del
 * Santuario) con 4 objetos: Álbum, Tablitas, Pila de sobres, Tarro de staking.
 *
 * API pública: setInventory / openAlbum / closeAlbum / setAlbumPage / dispose.
 */
import * as THREE from "three";
import { box, cyl, flat, ellipseShape, sign, textPlane, boardTexture, PAL } from "./paperPrimitives";
import { mark } from "./hotspots";
import type { ThreeWorldEngine } from "./ThreeWorldEngine";
import { CardTextureCache } from "./cardTextures";
import type { QualityTier } from "./qualityTier";

// ── Tipos de datos ──────────────────────────────────────────────────────────

export interface MochilaInventory {
  cards: { num: number; qty: number; firstEdition: boolean }[];
  totalCards: 54;
  boards: { id: number; name: string; card_ids: number[]; staking_accumulated?: number; is_rented?: boolean; market_listed?: boolean }[];
  slots: { used_slots: number; unlocked_slots: number; next_cost_gal?: number };
  packs: { itemId: number; name: string; count: number }[];
  staking: number; // FRJ acumulados en todos los tableros
}

// ── Constantes ──────────────────────────────────────────────────────────────

const PETATE_X = 2.4;
const PETATE_Z = 2.4;
const PETATE_Y = 1.55; // altura de la plataforma de la sala

const ALBUM_CARDS_PER_PAGE = 8;

// ── Clase principal ─────────────────────────────────────────────────────────

export class MochilaScene3D {
  readonly group = new THREE.Group();

  private engine: ThreeWorldEngine | null = null;
  private texCache: CardTextureCache | null = null;
  private tier: QualityTier = "media";

  // Objetos del petate
  private albumMesh: THREE.Group | null = null;
  private tableGroup: THREE.Group | null = null;
  private packGroup: THREE.Group | null = null;
  private starrGroup: THREE.Group | null = null;

  // Estado del álbum abierto
  private albumOpen = false;
  private albumFanGroup: THREE.Group | null = null;
  private albumPage = 0;
  private albumCards: { num: number; qty: number }[] = [];
  private albumFanMeshes: THREE.Mesh[] = [];
  private albumDotMesh: THREE.Mesh | null = null;
  private albumPagesTotal = 0;

  // Animación
  private albumFanTargetX = 0;
  private albumFanCurrentX = 0;
  private albumBobT = 0;

  private inventory: MochilaInventory | null = null;
  private disposers: (() => void)[] = [];

  /** Registrar en el animationLoop del motor. */
  readonly animate: (t: number, dt: number) => void = (t, dt) => {
    this._animate(t, dt);
  };

  constructor(engine: ThreeWorldEngine, tier: QualityTier = "media") {
    this.engine = engine;
    this.tier = tier;
    this.texCache = new CardTextureCache(tier);
    this._buildPetate();
  }

  // ── API pública ───────────────────────────────────────────────────────────

  setInventory(inv: MochilaInventory): void {
    this.inventory = inv;
    this._rebuildObjects();
  }

  openAlbum(page = 0): void {
    if (!this.inventory) return;
    this.albumOpen = true;
    this.albumPage = page;
    const owned = this.inventory.cards.filter((c) => c.qty > 0);
    this.albumCards = owned;
    this.albumPagesTotal = Math.ceil(owned.length / ALBUM_CARDS_PER_PAGE);
    this._buildAlbumFan();
    if (this.albumMesh && this.engine) {
      this.engine.focusObject(this.albumMesh, 0.45);
      this.engine.setDragHandler({
        move: (dxPx) => {
          const ppu = this.engine?.worldUnitsPerPx() ?? 0.01;
          this.albumFanTargetX = -(dxPx * ppu) * 0.4;
        },
        end: (vxPx) => {
          // snap a página por velocidad
          const threshold = 40;
          if (vxPx < -threshold) {
            this.setAlbumPage(Math.min(this.albumPage + 1, this.albumPagesTotal - 1));
          } else if (vxPx > threshold) {
            this.setAlbumPage(Math.max(this.albumPage - 1, 0));
          }
          this.albumFanTargetX = 0;
        },
      });
    }
  }

  closeAlbum(): void {
    this.albumOpen = false;
    this._destroyAlbumFan();
    this.engine?.setDragHandler(null);
    this.engine?.resetFocus();
  }

  setAlbumPage(page: number): void {
    this.albumPage = Math.max(0, Math.min(page, this.albumPagesTotal - 1));
    this.albumFanTargetX = 0;
    this.albumFanCurrentX = 0;
    this._buildAlbumFan();
  }

  dispose(): void {
    this.closeAlbum();
    this.texCache?.dispose();
    this._clearGroup();
    for (const d of this.disposers) d();
    this.disposers = [];
  }

  // ── Construcción del petate ───────────────────────────────────────────────

  private _buildPetate(): void {
    const g = this.group;
    g.position.set(PETATE_X, PETATE_Y, PETATE_Z);

    // Tapete ovalado color arena
    const mat = flat(ellipseShape(1.1, 0.8), PAL.arena, 0.92);
    mat.position.set(0, 0.005, 0);
    mat.rotation.x = -Math.PI / 2;
    g.add(mat);

    // Borde de palma (fibras)
    const rim = flat(ellipseShape(1.15, 0.85), PAL.arenaCalida, 0.6);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.003;
    g.add(rim);
  }

  private _rebuildObjects(): void {
    // Limpiar objetos anteriores
    if (this.albumMesh) { this.group.remove(this.albumMesh); this._disposeObj(this.albumMesh); this.albumMesh = null; }
    if (this.tableGroup) { this.group.remove(this.tableGroup); this._disposeObj(this.tableGroup); this.tableGroup = null; }
    if (this.packGroup) { this.group.remove(this.packGroup); this._disposeObj(this.packGroup); this.packGroup = null; }
    if (this.starrGroup) { this.group.remove(this.starrGroup); this._disposeObj(this.starrGroup); this.starrGroup = null; }

    const inv = this.inventory;
    if (!inv) return;

    // ── Álbum ──
    const albumG = new THREE.Group();
    albumG.position.set(-0.55, 0.12, -0.15);
    const cover = box(0.38, 0.52, 0.06, PAL.madera, 0.15);
    cover.rotation.z = 0.08;
    const owned = inv.cards.filter((c) => c.qty > 0);
    const distinct = owned.length;
    const albumSign = sign(`🃏 Álbum ${distinct}/54`, 0.12);
    albumSign.position.set(0, 0.3, 0.04);
    albumSign.rotation.y = 0.08;
    albumG.add(cover);
    albumG.add(albumSign);
    mark(albumG, { kind: "album" });
    albumG.userData.stallId = "album";
    this.group.add(albumG);
    this.albumMesh = albumG;

    // ── Tablitas ──
    const tableG = new THREE.Group();
    tableG.position.set(-0.1, 0, 0);
    const totalSlots = inv.slots.unlocked_slots;
    const boards = inv.boards;
    const MAX_BOARDS_SHOWN = Math.min(totalSlots, 8);

    for (let i = 0; i < MAX_BOARDS_SHOWN; i++) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const bx = col * 0.56 - 0.84;
      const bz = row * 0.78 - 0.3;
      const board = boards[i];
      const slotG = new THREE.Group();
      slotG.position.set(bx, 0.01, bz);

      if (board) {
        const nums = board.card_ids.slice(0, 16);
        const btex = boardTexture(nums, board.name);
        const bMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(0.5, 0.72),
          new THREE.MeshBasicMaterial({ map: btex, side: THREE.DoubleSide }),
        );
        bMesh.rotation.x = -Math.PI / 2;
        bMesh.position.y = 0.01;
        slotG.add(bMesh);
        // Nombre + staking badge
        if ((board.staking_accumulated ?? 0) > 0) {
          const badge = sign(`🪙 ${board.staking_accumulated}`, 0.09);
          badge.position.set(0, 0.06, 0.32);
          slotG.add(badge);
        }
        mark(slotG, { kind: "board", boardId: board.id });
        slotG.userData.stallId = `board-${board.id}`;
      } else if (i < totalSlots) {
        // Slot vacío desbloqueado → "+"
        const emptyBoard = new THREE.Mesh(
          new THREE.PlaneGeometry(0.5, 0.72),
          new THREE.MeshBasicMaterial({ color: 0xd0c4b0, transparent: true, opacity: 0.7 }),
        );
        emptyBoard.rotation.x = -Math.PI / 2;
        slotG.add(emptyBoard);
        const plusSign = textPlane("+", 0.18, "#7c5c3a");
        plusSign.rotation.x = -Math.PI / 2;
        plusSign.position.y = 0.015;
        slotG.add(plusSign);
        mark(slotG, { kind: "board-new" });
        slotG.userData.stallId = "board-new";
      }

      tableG.add(slotG);
    }

    // Slot bloqueado si aplica
    if (inv.slots.used_slots < 8 && boards.length >= totalSlots) {
      const lockG = new THREE.Group();
      lockG.position.set(0.84, 0.01, 0.4);
      const lockBoard = new THREE.Mesh(
        new THREE.PlaneGeometry(0.5, 0.72),
        new THREE.MeshBasicMaterial({ color: 0xaaaaaa, transparent: true, opacity: 0.5 }),
      );
      lockBoard.rotation.x = -Math.PI / 2;
      lockG.add(lockBoard);
      const lockPlane = textPlane("🔒", 0.18, "#666");
      lockPlane.rotation.x = -Math.PI / 2;
      lockPlane.position.y = 0.015;
      lockG.add(lockPlane);
      if (inv.slots.next_cost_gal) {
        const costSign = sign(`${inv.slots.next_cost_gal} FRJ`, 0.09);
        costSign.position.set(0, 0.05, 0.35);
        lockG.add(costSign);
      }
      mark(lockG, { kind: "slot-unlock" });
      lockG.userData.stallId = "slot-unlock";
      tableG.add(lockG);
    }

    tableG.position.set(0.3, 0.02, -0.1);
    this.group.add(tableG);
    this.tableGroup = tableG;

    // ── Pila de sobres sellados ──
    if (inv.packs.length > 0) {
      const packG = new THREE.Group();
      const pack = inv.packs[0];
      const stackN = Math.min(pack.count, 3);
      for (let i = 0; i < stackN; i++) {
        const p = box(0.26, 0.36, 0.05, PAL.magenta, 0.18);
        p.position.set(0, i * 0.06, 0);
        packG.add(p);
      }
      if (pack.count > 1) {
        const qSign = sign(`×${pack.count}`, 0.1);
        qSign.position.set(0, stackN * 0.06 + 0.06, 0);
        packG.add(qSign);
      }
      packG.position.set(-0.62, 0.02, 0.3);
      packG.rotation.x = -Math.PI / 2;
      mark(packG, { kind: "pack", itemId: pack.itemId });
      this.group.add(packG);
      this.packGroup = packG;
    }

    // ── Tarro de staking ──
    if (inv.staking > 0) {
      const starrG = new THREE.Group();
      const jar = cyl(0.12, 0.14, 0.22, PAL.amarillo, 12);
      jar.position.y = 0.11;
      starrG.add(jar);
      const starrSign = sign(`🪙 ${inv.staking}`, 0.1);
      starrSign.position.set(0, 0.28, 0);
      starrG.add(starrSign);
      starrG.position.set(0.72, 0.02, 0.35);
      mark(starrG, { kind: "staking" });
      starrG.userData.stallId = "staking";
      this.group.add(starrG);
      this.starrGroup = starrG;
    }
  }

  // ── Álbum en abanico ─────────────────────────────────────────────────────

  private _buildAlbumFan(): void {
    this._destroyAlbumFan();
    if (!this.albumMesh) return;

    const fanG = new THREE.Group();
    const wp = new THREE.Vector3();
    this.albumMesh.getWorldPosition(wp);
    fanG.position.set(wp.x, wp.y + 0.55, wp.z);

    const page = this.albumPage;
    const start = page * ALBUM_CARDS_PER_PAGE;
    const cards = this.albumCards.slice(start, start + ALBUM_CARDS_PER_PAGE);
    const n = cards.length;

    this.albumFanMeshes = [];

    for (let i = 0; i < n; i++) {
      const card = cards[i];
      const angle = (n === 1 ? 0 : ((i / (n - 1)) - 0.5)) * 0.7;
      const cardMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.42, 0.63),
        new THREE.MeshBasicMaterial({
          map: this.texCache?.get(card.num, () => this._updateFanTex(i, card.num)) ?? undefined,
          side: THREE.DoubleSide,
          transparent: true,
        }),
      );
      cardMesh.rotation.z = angle;
      cardMesh.position.set(
        Math.sin(angle) * 0.18,
        Math.cos(angle * 0.3) * 0.05,
        i * 0.01,
      );
      if (card.qty > 1) {
        const badge = sign(`×${card.qty}`, 0.09, PAL.naranja, "#fff");
        badge.position.set(0.18, 0.28, 0.02);
        cardMesh.add(badge);
      }
      mark(cardMesh, { kind: "card", cardId: card.num });
      cardMesh.userData.stallId = `card-${card.num}`;
      fanG.add(cardMesh);
      this.albumFanMeshes.push(cardMesh);
    }

    // Puntos de página
    if (this.albumPagesTotal > 1) {
      const dots = Array.from({ length: this.albumPagesTotal }, (_, i) =>
        i === page ? "●" : "○"
      ).join(" ");
      const dotMesh = textPlane(dots, 0.09, "#fff7ec");
      dotMesh.position.set(0, -0.38, 0);
      fanG.add(dotMesh);
      this.albumDotMesh = dotMesh;
    }

    this.albumFanGroup = fanG;
    this.albumFanTargetX = 0;
    this.albumFanCurrentX = 0;
    if (this.engine) {
      this.engine.scene.add(fanG);
    }
  }

  private _updateFanTex(i: number, cardNum: number): void {
    const mesh = this.albumFanMeshes[i];
    if (!mesh) return;
    const mat = mesh.material as THREE.MeshBasicMaterial;
    mat.map = this.texCache?.get(cardNum) ?? null;
    mat.needsUpdate = true;
  }

  private _destroyAlbumFan(): void {
    if (this.albumFanGroup) {
      this.engine?.scene.remove(this.albumFanGroup);
      this.albumFanGroup.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats) {
          const bm = mat as THREE.MeshBasicMaterial;
          // No dispose the texCache-managed textures
          bm.dispose();
        }
      });
      this.albumFanGroup = null;
      this.albumFanMeshes = [];
      this.albumDotMesh = null;
    }
  }

  // ── Loop de animación ─────────────────────────────────────────────────────

  private _animate(_t: number, dt: number): void {
    this.albumBobT += dt;
    // Flotación del álbum
    if (this.albumMesh) {
      this.albumMesh.position.y = 0.12 + Math.sin(this.albumBobT * 1.8) * 0.015;
    }
    // Swipe lerp
    if (this.albumFanGroup && this.albumOpen) {
      this.albumFanCurrentX += (this.albumFanTargetX - this.albumFanCurrentX) * Math.min(1, dt * 12);
      this.albumFanGroup.position.x = this.albumFanCurrentX;
    }
  }

  // ── Utilidades ────────────────────────────────────────────────────────────

  private _clearGroup(): void {
    this._disposeObj(this.group);
  }

  private _disposeObj(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      const m = child as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) (mat as THREE.Material).dispose();
    });
  }
}

/** Datos de staking del inventario (FRJ totales acumulados). */
export function sumStaking(boards: MochilaInventory["boards"]): number {
  return boards.reduce((acc, b) => acc + (b.staking_accumulated ?? 0), 0);
}
