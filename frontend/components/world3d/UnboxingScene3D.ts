/**
 * F8 — Revelado de sobres en 3D.
 * Reemplaza UnboxingModal.tsx + useUnboxing.ts.
 */
import * as THREE from "three";
import { CardTextureCache } from "./cardTextures";
import { LOTERIA_EMOJI } from "@/components/ui/LoteriaCard";
import type { ThreeWorldEngine } from "./ThreeWorldEngine";

// Pack-theme color map
const THEME_COLOR: Record<string, number> = {
  fiesta: 0xe4007c,
  nido:   0x10b981,
  cosmos: 0x818cf8,
  foil:   0xf59e0b,
  pure:   0x9333ea,
};

function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }

/** Dim plane: fills viewport, blocks taps to world. renderOrder=9. */
function makeDim(): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(300, 300),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.62, depthTest: false }),
  );
  m.renderOrder = 9;
  return m;
}

/** Simple canvas text sprite */
function labelSprite(text: string, sizePx = 52): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 80;
  const ctx = c.getContext("2d")!;
  ctx.font = `bold ${sizePx}px sans-serif`;
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 40);
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.renderOrder = 12;
  return sp;
}

function emojiSprite(emoji: string): THREE.Sprite {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.font = "80px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(emoji, 64, 64);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
  sp.renderOrder = 12;
  return sp;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface CardLike { dynamic_rarity?: string; is_shiny?: boolean; item_metadata?: Record<string, any>; name?: string; }

export interface UnboxingOpts { ownedNums?: Set<number>; }

export class UnboxingScene3D {
  private engine: ThreeWorldEngine;
  private cache: CardTextureCache;
  private resolvePlay: (() => void) | null = null;
  private group: (THREE.Group & { onTap?: (obj: THREE.Object3D | null) => void }) | null = null;
  private animFn: (() => void) | null = null;

  constructor(engine: ThreeWorldEngine) {
    this.engine = engine;
    this.cache = new CardTextureCache(engine.quality);
  }

  playUnboxing(cards: CardLike[], pack: { theme?: string; name?: string }, opts: UnboxingOpts = {}): Promise<void> {
    return new Promise((resolve) => {
      this.resolvePlay = resolve;
      this._build(cards, pack, opts);
    });
  }

  private _build(cards: CardLike[], pack: { theme?: string; name?: string }, opts: UnboxingOpts) {
    const eng = this.engine;
    const theme = pack.theme ?? "pure";
    const color = THEME_COLOR[theme] ?? 0x9333ea;
    const pxPerUnit = 1 / eng.worldUnitsPerPx();
    const viewW = eng.overlayInfo().host.clientWidth / pxPerUnit;  // world units of visible width

    // Envelope size: 70% of view width, ~1.4 aspect ratio
    const envW = Math.min(viewW * 0.70, 3.2);
    const envH = envW * 1.4;

    const group = new THREE.Group() as THREE.Group & { onTap?: (obj: THREE.Object3D | null) => void };
    // Position group at cam target facing camera
    const { camTarget: ct, az } = eng.overlayInfo();
    group.position.copy(ct);
    group.rotation.y = az;

    // Dim backdrop
    const dim = makeDim();
    dim.position.set(0, 0, -0.5);
    group.add(dim);

    // ── Envelope ─────────────────────────────────────────────────────────────
    const envGroup = new THREE.Group();
    envGroup.renderOrder = 10;

    // Bottom half
    const bottomH = envH * 0.55;
    const bottomMat = new THREE.MeshBasicMaterial({ color, depthTest: false });
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(envW, bottomH, 0.06), bottomMat);
    bottom.renderOrder = 10;
    bottom.position.set(0, -bottomH * 0.5 + envH * 0.5 - envH, 0);
    envGroup.add(bottom);

    // Top flap: pivot at its bottom edge, so pivot at y = 0 within flapGroup
    const flapH = envH * 0.55;
    const flapGroup = new THREE.Group();
    flapGroup.position.set(0, bottom.position.y + bottomH * 0.5, 0);  // base of flap
    const flapMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.3).getHex(), depthTest: false });
    const flap = new THREE.Mesh(new THREE.BoxGeometry(envW, flapH, 0.05), flapMat);
    flap.renderOrder = 10;
    flap.position.set(0, flapH * 0.5, 0);  // pivot at bottom
    flapGroup.add(flap);
    envGroup.add(flapGroup);

    // Pack name label
    const nameLbl = labelSprite(pack.name ?? "Sobre", 44);
    const lw = envW * 0.85;
    nameLbl.scale.set(lw, lw * 80 / 512, 1);
    nameLbl.position.set(0, bottom.position.y, 0.05);
    envGroup.add(nameLbl);

    // Hint label
    const hintLbl = labelSprite("Desliza para rasgar →", 36);
    const hw = envW * 0.9;
    hintLbl.scale.set(hw, hw * 80 / 512, 1);
    hintLbl.position.set(0, bottom.position.y - bottomH * 0.3, 0.05);
    envGroup.add(hintLbl);

    group.add(envGroup);

    // ── Card planes (hidden until reveal) ────────────────────────────────────
    const cardW = 0.42, cardH = 0.63;
    const count = Math.min(cards.length, 7);
    const cardGroups: THREE.Group[] = [];
    const flipped: boolean[] = new Array(count).fill(false);
    let nextToFlip = 0;
    let summaryShown = false;
    let envelopeOpen = false;

    for (let i = 0; i < count; i++) {
      const card = cards[i];
      const cardNum: number = card.item_metadata?.numero_loteria ?? 0;
      const cg = new THREE.Group();
      cg.visible = false;
      cg.renderOrder = 11;

      // Back face
      const backMat = new THREE.MeshBasicMaterial({ color, depthTest: false, side: THREE.FrontSide });
      const backMesh = new THREE.Mesh(new THREE.PlaneGeometry(cardW, cardH), backMat);
      backMesh.renderOrder = 11;
      cg.add(backMesh);

      // Front face (rotated PI)
      const frontTex = this.cache.get(cardNum, () => { if (frontMesh.material) (frontMesh.material as THREE.MeshBasicMaterial).needsUpdate = true; });
      const frontMat = new THREE.MeshBasicMaterial({ map: frontTex, depthTest: false, side: THREE.FrontSide });
      const frontMesh = new THREE.Mesh(new THREE.PlaneGeometry(cardW, cardH), frontMat);
      frontMesh.rotation.y = Math.PI;
      frontMesh.renderOrder = 11;
      cg.add(frontMesh);

      // Rarity halo (for rare+)
      const rarity = card.dynamic_rarity?.toLowerCase() ?? "common";
      if (rarity === "rare" || rarity === "épica" || rarity === "legendaria" || rarity === "mitica") {
        const haloColor = rarity === "rare" ? 0x00e5ff : rarity.startsWith("l") ? 0xffd700 : 0xba68c8;
        const halo = new THREE.Mesh(
          new THREE.RingGeometry(cardW * 0.55, cardW * 0.65, 24),
          new THREE.MeshBasicMaterial({ color: haloColor, transparent: true, opacity: 0.6, depthTest: false, side: THREE.DoubleSide }),
        );
        halo.renderOrder = 10;
        cg.add(halo);
      }

      // "NUEVA" badge
      if (opts.ownedNums && !opts.ownedNums.has(cardNum)) {
        const badge = labelSprite("✨ NUEVA", 30);
        badge.scale.set(0.35, 0.07, 1);
        badge.position.set(0, cardH * 0.55, 0.02);
        cg.add(badge);
      }

      // Emoji placeholder visible before flip
      const emoji = LOTERIA_EMOJI[cardNum] ?? "🃏";
      const ep = emojiSprite(emoji);
      ep.scale.set(cardW * 0.7, cardW * 0.7, 1);
      ep.name = "emojiPlaceholder";
      cg.add(ep);

      cardGroups.push(cg);
      group.add(cg);
    }

    // ── State machine ─────────────────────────────────────────────────────────
    let dragProgress = 0;
    const TEAR_DIST_PX = pxPerUnit * envW * 0.6;

    const openEnvelope = () => {
      envelopeOpen = true;
      eng.setDragHandler(null);
      // Remove hint
      envGroup.remove(hintLbl);
      // Animate halves separating + show cards
      const startY = flapGroup.position.y;
      const startBY = bottom.position.y;
      let t = 0;
      const openAnim = () => {
        t += 0.016;
        const p = Math.min(1, t * 2);
        // Bounce envelope: sin(bt*18)*0.09*exp(-bt*5)
        const env = p < 1 ? 1 + Math.sin(t * 18) * 0.09 * Math.exp(-t * 5) : 1;
        flapGroup.position.y = startY + p * envH * 0.4;
        flapGroup.rotation.x = -p * Math.PI * 0.6;
        bottom.position.y = startBY - p * envH * 0.3;
        envGroup.scale.setScalar(env);

        if (p >= 1) {
          // Remove envelope, show cards in fan
          eng.onAfterRender.delete(openAnim);
          group.remove(envGroup);
          if (!eng.reducedMotion) eng.spawnBubbleBurst(group.position);

          // Fan out cards
          const fanSpread = Math.min(Math.PI * 0.55, (count - 1) * 0.18);
          const fanR = count > 1 ? 1.2 : 0;
          cardGroups.forEach((cg, idx) => {
            cg.visible = true;
            const angle = count > 1 ? -fanSpread / 2 + (fanSpread / (count - 1)) * idx : 0;
            const tx = Math.sin(angle) * fanR;
            const ty = -Math.cos(angle) * 0.15 + 0.1;
            cg.position.set(tx, ty, 0.01 * idx);
            cg.rotation.z = -angle * 0.5;
            // Animate card appearing
            cg.scale.setScalar(0.01);
            let ct2 = 0;
            const cardIn = () => {
              ct2 += 0.016;
              const delay = idx * 0.06;
              const pt = Math.min(1, (ct2 - delay) / 0.25);
              if (pt > 0) {
                cg.scale.setScalar(pt);
                if (pt >= 1) { cg.scale.setScalar(1); eng.onAfterRender.delete(cardIn); }
              }
            };
            eng.onAfterRender.add(cardIn);
          });
        }
      };
      eng.onAfterRender.add(openAnim);
    };

    const flipCard = (idx: number) => {
      if (idx >= count || flipped[idx]) return;
      flipped[idx] = true;
      const cg = cardGroups[idx];
      let t = 0;
      const flipAnim = () => {
        t += 0.016;
        const p = Math.min(1, t / 0.18);
        cg.rotation.y = p * Math.PI;
        if (p >= 1) {
          cg.rotation.y = Math.PI;
          eng.onAfterRender.delete(flipAnim);
          nextToFlip = idx + 1;

          // Remove emoji placeholder after flip
          const ep = cg.getObjectByName("emojiPlaceholder");
          if (ep) cg.remove(ep);

          // Legendary burst
          const rarity = cards[idx].dynamic_rarity?.toLowerCase() ?? "";
          if (rarity.startsWith("l") || rarity === "mitica") {
            eng.spawnBubbleBurst(group.position.clone().add(cg.position));
          }

          if (nextToFlip >= count && !summaryShown) {
            summaryShown = true;
            const newCount = opts.ownedNums
              ? cards.filter((c) => !opts.ownedNums!.has(c.item_metadata?.numero_loteria ?? -1)).length
              : 0;
            const lines = newCount > 0 ? [`${count} cartas · ${newCount} nuevas`] : [`${count} cartas obtenidas`];
            // Use the worldCards system via a simple overlay panel
            showSummary(lines);
          }
        }
      };
      eng.onAfterRender.add(flipAnim);
    };

    const showSummary = (lines: string[]) => {
      // Small summary text above the cards
      const sumSp = labelSprite(lines[0], 40);
      sumSp.scale.set(2.8, 2.8 * 80 / 512, 1);
      sumSp.position.set(0, cardH + 0.25, 0.1);
      sumSp.name = "summary";
      group.add(sumSp);

      const closeSp = labelSprite("Toca para cerrar", 32);
      closeSp.scale.set(2.2, 2.2 * 80 / 512, 1);
      closeSp.position.set(0, cardH + 0.55, 0.1);
      closeSp.name = "closeHint";
      closeSp.userData.action = { kind: "reveal-done" };
      group.add(closeSp);
    };

    // Install drag handler for tearing
    if (!eng.reducedMotion) {
      eng.setDragHandler({
        move: (dxPx) => {
          dragProgress = Math.max(0, Math.min(1, dxPx / TEAR_DIST_PX));
          flapGroup.rotation.x = -dragProgress * Math.PI * 0.5;
          hintLbl.material.opacity = 1 - dragProgress;
        },
        end: (vxPx) => {
          const finalP = dragProgress + vxPx * 0.01;
          if (finalP > 0.6) {
            openEnvelope();
          } else {
            // Spring back
            const spring = () => {
              flapGroup.rotation.x = lerp(flapGroup.rotation.x, 0, 0.18);
              if (Math.abs(flapGroup.rotation.x) < 0.01) { flapGroup.rotation.x = 0; eng.onAfterRender.delete(spring); }
            };
            eng.onAfterRender.add(spring);
          }
        },
      });
    } else {
      // reducedMotion: first drag opens instantly
      eng.setDragHandler({
        move: () => { openEnvelope(); },
        end: () => {},
      });
    }

    // Tap handler
    group.onTap = (hitObj) => {
      if (!envelopeOpen) {
        // Tap on envelope = open
        openEnvelope();
        return;
      }
      // Check if "close" hit
      if (hitObj?.userData?.action?.kind === "reveal-done" || summaryShown && !hitObj) {
        this._done();
        return;
      }
      // Flip next card
      if (nextToFlip < count) flipCard(nextToFlip);
    };

    this.group = group;
    eng.showOverlayGroup(group);
  }

  private _done() {
    const eng = this.engine;
    eng.setDragHandler(null);
    eng.hideOverlayGroup();
    this.group = null;
    this.animFn = null;
    this.resolvePlay?.();
    this.resolvePlay = null;
  }

  dispose() {
    this.cache.dispose();
  }
}
