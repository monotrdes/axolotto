/**
 * F3 — Caché LRU de texturas de cartas de lotería para el álbum 3D.
 * Tope por tier: alta=54, media=32, ligera=16.
 * Placeholder emoji mientras carga; cartas no poseídas = material gris.
 */
import * as THREE from "three";
import { CARD_IMAGE, LOTERIA_EMOJI } from "@/components/ui/LoteriaCard";
import type { QualityTier } from "./qualityTier";

const CAP: Record<QualityTier, number> = { alta: 54, media: 32, ligera: 16 };

/** Nodo de la lista doblemente enlazada (LRU). */
interface LRUNode {
  key: number;
  tex: THREE.Texture;
  prev: LRUNode | null;
  next: LRUNode | null;
}

export class CardTextureCache {
  private map = new Map<number, LRUNode>();
  private head: LRUNode | null = null; // MRU end
  private tail: LRUNode | null = null; // LRU end
  private cap: number;
  private tier: QualityTier;

  constructor(tier: QualityTier) {
    this.tier = tier;
    this.cap = CAP[tier];
  }

  /** Retorna la textura cacheada o dispara una carga asíncrona. */
  get(cardNum: number, onLoad?: () => void): THREE.Texture {
    const existing = this.map.get(cardNum);
    if (existing) {
      this.promoteToHead(existing);
      return existing.tex;
    }
    // Crear placeholder emoji mientras carga
    const placeholder = this.makePlaceholder(cardNum);
    const url = CARD_IMAGE[cardNum];
    if (url) {
      const loader = new THREE.TextureLoader();
      loader.load(url, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        if (this.tier === "ligera") {
          tex.generateMipmaps = false;
          tex.minFilter = THREE.LinearFilter;
        }
        // Sustituir la textura placeholder en el nodo si aún existe
        const node = this.map.get(cardNum);
        if (node) {
          node.tex.dispose();
          node.tex = tex;
          onLoad?.();
        } else {
          // Si fue eviccionado mientras cargaba, descartamos
          tex.dispose();
        }
      });
    }
    this.insert(cardNum, placeholder);
    return placeholder;
  }

  dispose(): void {
    for (const node of this.map.values()) node.tex.dispose();
    this.map.clear();
    this.head = this.tail = null;
  }

  private makePlaceholder(cardNum: number): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#2a2a4a";
    ctx.fillRect(0, 0, 64, 64);
    ctx.font = "36px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(LOTERIA_EMOJI[cardNum] ?? "🃏", 32, 32);
    return new THREE.CanvasTexture(c);
  }

  private insert(key: number, tex: THREE.Texture): void {
    if (this.map.size >= this.cap) this.evict();
    const node: LRUNode = { key, tex, prev: null, next: this.head };
    if (this.head) this.head.prev = node;
    this.head = node;
    if (!this.tail) this.tail = node;
    this.map.set(key, node);
  }

  private promoteToHead(node: LRUNode): void {
    if (node === this.head) return;
    // Unlink
    if (node.prev) node.prev.next = node.next;
    if (node.next) node.next.prev = node.prev;
    if (node === this.tail) this.tail = node.prev;
    // Reinsert at head
    node.prev = null;
    node.next = this.head;
    if (this.head) this.head.prev = node;
    this.head = node;
  }

  private evict(): void {
    const lru = this.tail;
    if (!lru) return;
    if (lru.prev) lru.prev.next = null;
    this.tail = lru.prev;
    if (this.head === lru) this.head = null;
    lru.tex.dispose();
    this.map.delete(lru.key);
  }
}
