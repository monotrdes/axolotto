/**
 * F8 — Revelado de cápsulas en 3D.
 * Reemplaza GashaponRevealHost + RevealSequence + CapsuleDropPhase + CapsuleOpenPhase +
 * PrizeRevealPhase + LegendaryOverlay + Particles de components/gashapon/.
 */
import * as THREE from "three";
import type { ThreeWorldEngine } from "./ThreeWorldEngine";
import type { GashaponRollResult } from "@/components/play/hotspotRouter";
import type { Tier } from "@/components/gashapon/tierConfig";
import { TIER_CONFIG } from "@/components/gashapon/tierConfig";

const TIER_COLOR: Record<Tier, number> = {
  bronce: 0xd97706,
  plata:  0x94a3b8,
  oro:    0xeab308,
};

function makeDim(): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(300, 300),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.65, depthTest: false }),
  );
  m.renderOrder = 9;
  return m;
}

function labelSprite(text: string, sizePx = 48): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 80;
  const ctx = c.getContext("2d")!;
  ctx.font = `bold ${sizePx}px sans-serif`;
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 40);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
  sp.renderOrder = 12;
  return sp;
}

/** Single capsule node: sphere, drops from machinePos. */
function makeCapsule(color: number, radius = 0.38): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, depthTest: false });

  // Bottom hemisphere
  const bot = new THREE.Mesh(new THREE.SphereGeometry(radius, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat.clone());
  bot.renderOrder = 11;
  g.add(bot);

  // Top hemisphere (slightly lighter)
  const topMat = mat.clone();
  (topMat as THREE.MeshBasicMaterial).color.multiplyScalar(1.35);
  const top = new THREE.Group();
  const topMesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), topMat);
  topMesh.renderOrder = 11;
  top.add(topMesh);
  g.add(top);
  (g as unknown as { topHalf: THREE.Group }).topHalf = top;
  (g as unknown as { botHalf: THREE.Mesh }).botHalf = bot;
  return g;
}

function prizeLabel(result: GashaponRollResult): string {
  if (result.type === "frj" || result.type === "frijolito") return `🪙 +${result.amount ?? ""}`;
  const emoji = result.type === "card" ? "🃏" : result.type === "accesorio" ? "👒" : "📦";
  return `${emoji} ${result.name ?? "Premio"}`;
}

export class CapsuleReveal3D {
  private engine: ThreeWorldEngine;
  private resolvePlay: (() => void) | null = null;
  private group: (THREE.Group & { onTap?: (obj: THREE.Object3D | null) => void }) | null = null;

  constructor(engine: ThreeWorldEngine) {
    this.engine = engine;
  }

  playCapsule(
    results: GashaponRollResult[],
    machineObj: THREE.Object3D | null,
    tier: Tier,
  ): Promise<void> {
    return new Promise((resolve) => {
      this.resolvePlay = resolve;
      this._build(results, machineObj, tier);
    });
  }

  private _build(results: GashaponRollResult[], machineObj: THREE.Object3D | null, tier: Tier) {
    const eng = this.engine;
    const color = TIER_COLOR[tier] ?? 0x888888;
    const count = Math.min(results.length, 3);
    const isTriple = count > 1;

    const group = new THREE.Group() as THREE.Group & { onTap?: (obj: THREE.Object3D | null) => void };
    const { camTarget: ct, az } = eng.overlayInfo();
    group.position.copy(ct);
    group.rotation.y = az;

    const dim = makeDim();
    dim.position.set(0, 0, -1);
    group.add(dim);

    // Machine start position (above center or at machine)
    const machineWp = new THREE.Vector3();
    if (machineObj) machineObj.getWorldPosition(machineWp);
    const dropStart = machineObj ? machineWp.clone().sub(group.position) : new THREE.Vector3(0, 1.8, 0);

    // Build capsule nodes
    const capsules: THREE.Group[] = [];
    const spacing = 1.1;
    for (let i = 0; i < count; i++) {
      const cap = makeCapsule(color);
      cap.visible = false;
      cap.renderOrder = 11;
      const tx = isTriple ? (i - (count - 1) / 2) * spacing : 0;
      cap.userData.targetX = tx;
      capsules.push(cap);
      group.add(cap);
    }

    // State
    let currentIdx = 0;
    let phase: "drop" | "waitTap" | "open" | "prize" | "done" = "drop";

    const hintSp = labelSprite("Toca para abrir", 42);
    hintSp.scale.set(2.0, 2.0 * 80 / 512, 1);
    hintSp.position.set(0, -0.85, 0.05);
    hintSp.visible = false;
    group.add(hintSp);

    const startDrop = (idx: number) => {
      phase = "drop";
      const cap = capsules[idx];
      const tx = cap.userData.targetX as number;
      cap.visible = true;
      cap.position.set(dropStart.x, dropStart.y + 2.0, dropStart.z);
      cap.scale.setScalar(0.1);

      let t = 0;
      const dropAnim = () => {
        t += 0.016;
        const p = Math.min(1, t / 0.5);
        // Ease in drop + bounce
        cap.position.y = lerp(dropStart.y + 2.0, 0.0, 1 - Math.pow(1 - p, 2));
        cap.position.x = lerp(dropStart.x, tx, p);
        cap.scale.setScalar(lerp(0.1, 1, Math.min(1, p * 1.5)));

        if (p >= 1) {
          eng.onAfterRender.delete(dropAnim);
          // Bounce
          let bt = 0;
          const bounceAnim = () => {
            bt += 0.016;
            const env = 1 + Math.sin(bt * 18) * 0.09 * Math.exp(-bt * 5);
            cap.scale.setScalar(env);
            if (bt > 0.7) {
              cap.scale.setScalar(1);
              eng.onAfterRender.delete(bounceAnim);
              phase = "waitTap";
              hintSp.visible = true;
              if (!eng.reducedMotion) eng.focusObject(cap, 0.75);
            }
          };
          eng.onAfterRender.add(bounceAnim);
        }
      };
      eng.onAfterRender.add(dropAnim);
    };

    const openCapsule = (idx: number) => {
      phase = "open";
      hintSp.visible = false;
      const cap = capsules[idx];
      const top = (cap as unknown as { topHalf: THREE.Group }).topHalf;
      const result = results[idx];

      let t = 0;
      const openAnim = () => {
        t += 0.016;
        const p = Math.min(1, t / 0.3);
        top.position.y = lerp(0, 0.5, p);
        top.rotation.x = lerp(0, -Math.PI * 0.5, p);
        cap.position.y = lerp(cap.position.y, -0.15, 0.1);

        if (p >= 1) {
          eng.onAfterRender.delete(openAnim);
          // Burst on legendary
          if (result.is_legendary) {
            eng.spawnBubbleBurst(group.position.clone().add(cap.position));
          }
          showPrize(idx);
        }
      };
      eng.onAfterRender.add(openAnim);
    };

    const showPrize = (idx: number) => {
      phase = "prize";
      const result = results[idx];
      const cap = capsules[idx];
      const tx = cap.userData.targetX as number;

      const lbl = labelSprite(prizeLabel(result), 50);
      lbl.scale.set(2.4, 2.4 * 80 / 512, 1);
      lbl.position.set(tx, 0.6, 0.05);
      lbl.scale.setScalar(0.1);
      group.add(lbl);

      let t = 0;
      const riseAnim = () => {
        t += 0.016;
        const p = Math.min(1, t / 0.25);
        lbl.scale.set(lerp(0.1, 2.4, p), lerp(0.01, 2.4 * 80 / 512, p), 1);
        if (p >= 1) {
          eng.onAfterRender.delete(riseAnim);

          if (currentIdx + 1 < count) {
            // Next capsule after short delay
            let delay = 0;
            const waitNext = () => {
              delay += 0.016;
              if (delay > 0.4) {
                eng.onAfterRender.delete(waitNext);
                currentIdx++;
                startDrop(currentIdx);
              }
            };
            eng.onAfterRender.add(waitNext);
          } else {
            // Show summary
            showSummary();
          }
        }
      };
      eng.onAfterRender.add(riseAnim);
    };

    const showSummary = () => {
      phase = "done";
      const cfg = TIER_CONFIG[tier];
      const legCount = results.filter((r) => r.is_legendary).length;
      const sumText = legCount > 0 ? `${cfg.emoji} ¡${legCount} Legendaria(s)!` : `${cfg.emoji} ${count} cápsula(s) abierta(s)`;
      const sumSp = labelSprite(sumText, 44);
      sumSp.scale.set(2.6, 2.6 * 80 / 512, 1);
      sumSp.position.set(0, 0.85, 0.1);
      group.add(sumSp);

      const closeSp = labelSprite("Toca para cerrar", 34);
      closeSp.scale.set(2.0, 2.0 * 80 / 512, 1);
      closeSp.position.set(0, 1.1, 0.1);
      closeSp.userData.action = { kind: "reveal-done" };
      group.add(closeSp);
    };

    group.onTap = () => {
      if (phase === "waitTap") {
        openCapsule(currentIdx);
      } else if (phase === "done") {
        this._done();
      }
    };

    this.group = group;
    eng.showOverlayGroup(group);
    eng.lockCamera(true);
    startDrop(0);
  }

  private _done() {
    this.engine.lockCamera(false);
    this.engine.resetFocus();
    this.engine.hideOverlayGroup();
    this.group = null;
    this.resolvePlay?.();
    this.resolvePlay = null;
  }

  dispose() {}
}

function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }
