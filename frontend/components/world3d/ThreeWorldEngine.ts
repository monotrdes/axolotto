import * as THREE from "three";
import { detectQualityTier, TIER_PROFILE, type QualityTier, initAutoDegradation, recordFrameMs } from "./qualityTier";
import { type HotspotAction } from "./hotspots";

/**
 * Motor three.js del mundo-diorama 3D de papel (decisión 2026-06-12).
 * F1: diorama continuo — la cámara se desplaza entre las 3 áreas sin cortina.
 * HotspotAction tipado; home reemplaza BASE_TARGET fijo; showBubbles/hideBubbles.
 */

export interface SceneAnimation {
  (t: number, dt: number): void;
}

export interface StallFocus {
  x: number;
  z: number;
  /** Factor de zoom sobre el viewH base (0.6 = 40% más cerca). */
  zoom: number;
}

export interface World3DScene {
  group: THREE.Object3D;
  /** Objetos tocables; el primer ancestro con userData.action define la HotspotAction. */
  hotspots: THREE.Object3D[];
  animations: SceneAnimation[];
  /** Encuadres de enfoque por puesto (focusStall). */
  stallFocus: Record<string, StallFocus>;
  /**
   * Billboards 2D (axolotitos): el motor les fija el yaw de cámara cada
   * frame. Deben colgar del root de la escena (sin padres rotados).
   */
  billboards?: THREE.Object3D[];
  /** Animación de fundido (equivalente 3D de playMeltAnimation del Tianguis Pixi). */
  playMelt?(): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setStoreItems?(items: any[]): void;
  setShopActive?(stallId: string, active: boolean): void;
  // F2: listados P2P en el Tianguis
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setMarketListings?(listings: any[]): void;
  dispose(): void;
}

const HOME_Y = 0.8;
const HOME_Z = -0.4;

export class ThreeWorldEngine {
  renderer!: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera();
  quality: QualityTier = "media";
  reducedMotion = false;
  onHotspot: ((action: HotspotAction) => void) | null = null;
  /** Último objeto 3D raíz golpeado por un clic — usado por el router para anclar WorldCards. */
  lastHit: THREE.Object3D | null = null;

  /** Invocados al final de cada tick (después de render). */
  onAfterRender: Set<() => void> = new Set();

  // F8: Overlay 3D (revelados de sobres/cápsulas).
  // El grupo tiene un callback onTap que recibe el objeto golpeado (o null).
  private overlayGroup: (THREE.Group & { onTap?: (obj: THREE.Object3D | null) => void }) | null = null;

  /** F8: info de posición para escenas de revelado. */
  overlayInfo(): { camTarget: THREE.Vector3; az: number; host: HTMLElement } {
    return { camTarget: this.camTarget, az: this.az, host: this.host };
  }

  // F3: handler de arrastre activo (álbum swipe).
  private dragHandler: { move(dxPx: number): void; end(vxPx: number): void } | null = null;
  private dragStartX: number | null = null;
  private dragLastX: number | null = null;
  private dragLastT: number | null = null;
  private dragVx = 0;

  private host!: HTMLElement;
  private current: World3DScene | null = null;
  private clock = new THREE.Clock();
  private raf = 0;
  private running = false;
  private pausedByUi = false;
  private lastFrame = 0;
  private fpsCap = 60;

  // Cámara: target/zoom animados por lerp en el loop.
  private azBase = 0;
  private elBase = THREE.MathUtils.degToRad(34);
  private az = this.azBase;
  private el = this.elBase;
  private pointer = { x: 0, y: 0 };
  private home = new THREE.Vector3(0, HOME_Y, HOME_Z);
  private camTarget = new THREE.Vector3(0, HOME_Y, HOME_Z);
  private camTargetGoal = new THREE.Vector3(0, HOME_Y, HOME_Z);
  private zoom = 1;
  private zoomGoal = 1;
  private cameraLocked = false;

  private resizeObserver: ResizeObserver | null = null;
  private raycaster = new THREE.Raycaster();
  private downPos: { x: number; y: number } | null = null;

  private ambientLight!: THREE.AmbientLight;
  private sunLight!: THREE.DirectionalLight;
  private bubbles?: THREE.Points;
  private bubbleData: Array<{ seed: number; speed: number }> = [];
  private bubbleTexture!: THREE.Texture;
  private dynamicBubbles: Array<{
    sprite: THREE.Sprite;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    maxLife: number;
    wobbleSpeed: number;
    wobbleAmp: number;
    seed: number;
  }> = [];

  // Burbujas UI (showBubbles/hideBubbles)
  private uiBubbleGroup: THREE.Group | null = null;
  private uiBubbleTtlTimer: ReturnType<typeof setTimeout> | null = null;

  // Micro-interacciones: hover (solo desktop) y rebote de cartón al tocar.
  private hoverFine = false;
  private hoverNdc: THREE.Vector2 | null = null;
  private hoverRoot: THREE.Object3D | null = null;
  private frame = 0;
  private fx = new Map<THREE.Object3D, { base: number; k: number; bounceStart: number }>();

  private onVisibility = () => {
    if (document.hidden) this.stop();
    else if (!this.pausedByUi) this.start();
  };
  private onPointerMove = (e: PointerEvent) => {
    this.pointer.x = (e.clientX / window.innerWidth - 0.5) * 2;
    this.pointer.y = (e.clientY / window.innerHeight - 0.5) * 2;
    if (this.hoverFine) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.hoverNdc ??= new THREE.Vector2();
      this.hoverNdc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
    }
  };
  private onPointerDown = (e: PointerEvent) => {
    this.downPos = { x: e.clientX, y: e.clientY };
    if (this.dragHandler) {
      this.dragStartX = e.clientX;
      this.dragLastX = e.clientX;
      this.dragLastT = performance.now();
      this.dragVx = 0;
    }
  };
  private onPointerMoveForDrag = (e: PointerEvent) => {
    if (!this.dragHandler || this.dragStartX === null || !(e.buttons & 1)) return;
    const now = performance.now();
    const dt = Math.max(1, now - (this.dragLastT ?? now));
    this.dragVx = (e.clientX - (this.dragLastX ?? e.clientX)) / dt * 16;
    this.dragLastX = e.clientX;
    this.dragLastT = now;
    const dx = e.clientX - this.dragStartX;
    this.dragHandler.move(dx);
  };
  private onPointerUp = (e: PointerEvent) => {
    if (!this.downPos) return;
    const moved = Math.hypot(e.clientX - this.downPos.x, e.clientY - this.downPos.y);
    // Arrastre activo: delegar al dragHandler, no disparar tap
    if (this.dragHandler && this.dragStartX !== null && moved > 8) {
      this.dragHandler.end(this.dragVx);
      this.dragStartX = null;
      this.downPos = null;
      return;
    }
    this.dragStartX = null;
    this.downPos = null;
    if (moved > 12) return; // fue un arrastre, no un tap

    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );

    // F8: Overlay activo — consumir tap y delegarlo al overlay.
    if (this.overlayGroup) {
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObjects([this.overlayGroup], true);
      const hitObj = hits.length > 0 ? hits[0].object : null;
      this.overlayGroup.onTap?.(hitObj);
      return;
    }

    if (!this.current) return;
    if (this.quality !== "ligera") this.spawnBubbleBurstAtNdc(ndc);
    const root = this.stallRootAt(ndc);
    if (root) {
      this.lastHit = root;
      this.bounce(root);
      const action = this.resolveAction(root);
      if (action) this.onHotspot?.(action);
    } else {
      this.hideBubbles();
      if (this.zoomGoal !== 1) {
        this.resetFocus();
        this.onHotspot?.({ kind: "empty" });
      }
    }
  };

  /** Resuelve la HotspotAction de un objeto desde userData.action. */
  private resolveAction(obj: THREE.Object3D): HotspotAction | null {
    if (obj.userData.action) return obj.userData.action as HotspotAction;
    return null;
  }

  /** Primer ancestro con userData.action bajo el puntero, o null. */
  private stallRootAt(ndc: THREE.Vector2): THREE.Object3D | null {
    if (!this.current) return null;
    this.raycaster.setFromCamera(ndc, this.camera);
    // Incluir burbujas UI en el raycast
    const targets = [...this.current.hotspots];
    if (this.uiBubbleGroup) targets.push(this.uiBubbleGroup);
    const hits = this.raycaster.intersectObjects(targets, true);
    for (const hit of hits) {
      let obj: THREE.Object3D | null = hit.object;
      while (obj) {
        if (obj.userData?.action) return obj;
        obj = obj.parent;
      }
    }
    return null;
  }

  private spawnBubbleBurstAtNdc(ndc: THREE.Vector2): void {
    if (!this.current) return;
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.current.group.children, true);
    if (hits.length > 0) {
      this.spawnBubbleBurst(hits[0].point);
    }
  }

  spawnBubbleBurst(pos: THREE.Vector3): void {
    if (this.reducedMotion) return;
    const count = this.quality === "alta" ? 10 : (this.quality === "media" ? 6 : 4);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.bubbleTexture,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      const scale = 0.12 + Math.random() * 0.16;
      sprite.scale.set(scale, scale, 1);

      sprite.position.copy(pos);
      sprite.position.x += (Math.random() - 0.5) * 0.4;
      sprite.position.y += Math.random() * 0.2;
      sprite.position.z += (Math.random() - 0.5) * 0.4;

      this.scene.add(sprite);

      this.dynamicBubbles.push({
        sprite,
        vx: (Math.random() - 0.5) * 0.8,
        vy: 1.2 + Math.random() * 1.0,
        vz: (Math.random() - 0.5) * 0.8,
        life: 1.0,
        maxLife: 1.0 + Math.random() * 0.8,
        wobbleSpeed: 5 + Math.random() * 6,
        wobbleAmp: 0.1 + Math.random() * 0.15,
        seed: Math.random() * 100,
      });
    }
  }

  private fxFor(obj: THREE.Object3D): { base: number; k: number; bounceStart: number } {
    let st = this.fx.get(obj);
    if (!st) {
      st = { base: obj.scale.x, k: 1, bounceStart: -1 };
      this.fx.set(obj, st);
    }
    return st;
  }

  /** Rebote de cartón al tocar un puesto. */
  bounce(obj: THREE.Object3D): void {
    if (this.reducedMotion) return;
    this.fxFor(obj).bounceStart = this.clock.elapsedTime;
  }

  static create(host: HTMLElement): ThreeWorldEngine {
    const engine = new ThreeWorldEngine();
    engine.init(host);
    return engine;
  }

  private init(host: HTMLElement): void {
    this.host = host;
    this.quality = detectQualityTier();
    this.fpsCap = TIER_PROFILE[this.quality].fpsCap;
    this.reducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    this.hoverFine =
      window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ?? false;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, this.quality === "ligera" ? 1.5 : 2),
    );
    // Sombras suaves solo en tiers con presupuesto (el alma del look maqueta).
    this.renderer.shadowMap.enabled = this.quality !== "ligera";
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(this.renderer.domElement);

    // Neblina Xochimilco pre-hispánica cristalina (linear Fog).
    this.scene.fog = new THREE.Fog(0x35bdae, 35, 72);

    // Gradiente de laguna de Xochimilco ancestral.
    const bg = document.createElement("canvas");
    bg.width = 4;
    bg.height = 256;
    const bgCtx = bg.getContext("2d")!;
    const grad = bgCtx.createLinearGradient(0, 256, 0, 0);
    grad.addColorStop(0, "#104c48");
    grad.addColorStop(0.4, "#1d7c76");
    grad.addColorStop(0.8, "#4bd1c5");
    grad.addColorStop(1, "#ffe2c4");
    bgCtx.fillStyle = grad;
    bgCtx.fillRect(0, 0, 4, 256);
    const bgTex = new THREE.CanvasTexture(bg);
    bgTex.colorSpace = THREE.SRGBColorSpace;
    this.scene.background = bgTex;

    this.ambientLight = new THREE.AmbientLight(0xe3f9f6, 1.25);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e0, 2.1);
    this.sunLight.castShadow = this.quality !== "ligera";
    this.sunLight.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sunLight.shadow.camera, { left: -13, right: 13, top: 14, bottom: -14, far: 60 });
    this.sunLight.shadow.bias = -0.0004;
    this.scene.add(this.sunLight);
    // sunLight.target must be in the scene so lookAt works
    this.scene.add(this.sunLight.target);

    // Burbujas flotantes (Points).
    const bubbleCount = this.quality === "alta" ? 80 : (this.quality === "media" ? 40 : 18);
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(bubbleCount * 3);
    this.bubbleData = [];
    for (let i = 0; i < bubbleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 16;
      positions[i * 3 + 1] = Math.random() * 8;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 16 - 1;
      this.bubbleData.push({ seed: Math.random() * 100, speed: 0.35 + Math.random() * 0.4 });
    }
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));

    const bCanvas = document.createElement("canvas");
    bCanvas.width = 32;
    bCanvas.height = 32;
    const bCtx = bCanvas.getContext("2d")!;
    bCtx.clearRect(0, 0, 32, 32);
    bCtx.strokeStyle = "rgba(255, 255, 255, 0.75)";
    bCtx.lineWidth = 2.5;
    bCtx.beginPath();
    bCtx.arc(16, 16, 12, 0, Math.PI * 2);
    bCtx.stroke();
    bCtx.fillStyle = "rgba(255, 255, 255, 0.85)";
    bCtx.beginPath();
    bCtx.arc(11, 11, 3.5, 0, Math.PI * 2);
    bCtx.fill();

    const bTex = new THREE.CanvasTexture(bCanvas);
    this.bubbleTexture = bTex;
    const mat = new THREE.PointsMaterial({
      size: 0.26,
      map: bTex,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });

    this.bubbles = new THREE.Points(geo, mat);
    this.scene.add(this.bubbles);

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);

    document.addEventListener("visibilitychange", this.onVisibility);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointermove", this.onPointerMoveForDrag);
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);

    this.start();
  }

  setScene(scene: World3DScene): void {
    this.clearScene();
    this.current = scene;
    this.scene.add(scene.group);
    this.resetFocus(true);
  }

  clearScene(): void {
    if (!this.current) return;
    this.hideBubbles();
    this.fx.clear();
    this.hoverRoot = null;
    for (const b of this.dynamicBubbles) {
      this.scene.remove(b.sprite);
      b.sprite.geometry.dispose();
      (b.sprite.material as THREE.SpriteMaterial).dispose();
    }
    this.dynamicBubbles = [];
    this.scene.remove(this.current.group);
    this.current.dispose();
    this.current = null;
  }

  // ── Cámara pública ────────────────────────────────────

  /** Fija el punto de reposo de la cámara (home). resetFocus() vuelve aquí. */
  setHome(x: number, z: number): void {
    this.home.set(x, HOME_Y, z);
  }

  /** Navega a un stallFocus registrado (clave de escena o "area:*"). */
  focusStall(stallId: string): void {
    const focus = this.current?.stallFocus[stallId];
    if (!focus) return;
    this.focusPoint(focus.x, focus.z, focus.zoom);
  }

  /** Mueve la cámara a las coordenadas (x, z) con el zoom dado. */
  focusPoint(x: number, z: number, zoom: number): void {
    this.camTargetGoal.set(x, HOME_Y, z);
    this.zoomGoal = zoom;
    if (this.reducedMotion) this.snapCamera();
  }

  /** Mueve la cámara para encuadrar un Object3D con el zoom dado. */
  focusObject(obj: THREE.Object3D, zoom: number): void {
    const wp = new THREE.Vector3();
    obj.getWorldPosition(wp);
    this.focusPoint(wp.x, wp.z, zoom);
  }

  resetFocus(immediate = false): void {
    this.camTargetGoal.copy(this.home);
    this.zoomGoal = 1;
    if (immediate || this.reducedMotion) this.snapCamera();
  }

  /**
   * Bloquea/desbloquea parallax y wobble subacuático.
   * Útil durante cut-scenes o transiciones animadas.
   */
  lockCamera(locked: boolean): void {
    this.cameraLocked = locked;
  }

  /**
   * F3 — Instala un handler de arrastre horizontal (álbum swipe).
   * Mientras hay handler activo, pointermove con botón presionado llama move(dx)
   * y pointerup con desplazamiento >8px llama end(vx) en lugar de disparar hotspot.
   */
  setDragHandler(h: { move(dxPx: number): void; end(vxPx: number): void } | null): void {
    this.dragHandler = h;
    this.dragStartX = null;
  }

  /** Unidades de mundo por pixel CSS (útil para calcular radios mínimos en UI 3D). */
  worldUnitsPerPx(): number {
    const h = Math.max(1, this.host.clientHeight);
    return this.viewH() / h;
  }

  // ── Burbujas UI (menú radial in-world) ───────────────

  showBubbles(
    anchor: THREE.Object3D,
    items: { icon: string; label: string; action: HotspotAction; disabled?: boolean }[],
    opts?: { yOffset?: number; ttlMs?: number },
  ): void {
    this.hideBubbles();

    const { yOffset = 0.85, ttlMs = 6000 } = opts ?? {};
    const wp = new THREE.Vector3();
    anchor.getWorldPosition(wp);

    const group = new THREE.Group();
    group.position.set(wp.x, wp.y + yOffset, wp.z);
    // Orientar al eje de cámara (yaw = az)
    group.rotation.y = this.az;

    const n = Math.min(items.length, 4);
    const radius = Math.max(0.45, this.worldUnitsPerPx() * 24);

    for (let i = 0; i < n; i++) {
      const item = items[i];
      const angle = (Math.PI / (n + 1)) * (i + 1); // semicírculo
      const x = Math.cos(Math.PI - angle) * radius;
      const y = Math.sin(angle) * radius * 0.5;

      const bubble = new THREE.Group();
      bubble.position.set(x, y, 0);
      bubble.userData.action = item.action;

      const diskR = Math.max(0.14, this.worldUnitsPerPx() * 24);
      const disk = new THREE.Mesh(
        new THREE.CircleGeometry(diskR, 16),
        new THREE.MeshBasicMaterial({
          color: item.disabled ? 0xaaaaaa : 0xfff7ec,
          side: THREE.DoubleSide,
        }),
      );
      bubble.add(disk);

      // textPlane importado dinámicamente para evitar dependencia circular
      // Usamos un Sprite con CanvasTexture en su lugar (sin import de paperPrimitives aquí)
      const labelCanvas = document.createElement("canvas");
      labelCanvas.width = 64;
      labelCanvas.height = 64;
      const lCtx = labelCanvas.getContext("2d")!;
      lCtx.font = "bold 36px sans-serif";
      lCtx.textAlign = "center";
      lCtx.textBaseline = "middle";
      lCtx.fillText(item.icon, 32, 32);
      const labelTex = new THREE.CanvasTexture(labelCanvas);
      const labelSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthWrite: false }),
      );
      const s = diskR * 1.1;
      labelSprite.scale.set(s, s, 1);
      labelSprite.userData.action = item.action;
      bubble.add(labelSprite);

      group.add(bubble);
    }

    this.scene.add(group);
    this.uiBubbleGroup = group;

    if (this.uiBubbleTtlTimer) clearTimeout(this.uiBubbleTtlTimer);
    this.uiBubbleTtlTimer = setTimeout(() => this.hideBubbles(), ttlMs);
  }

  hideBubbles(): void {
    if (this.uiBubbleTtlTimer) {
      clearTimeout(this.uiBubbleTtlTimer);
      this.uiBubbleTtlTimer = null;
    }
    if (this.uiBubbleGroup) {
      this.scene.remove(this.uiBubbleGroup);
      this.uiBubbleGroup.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats) (mat as THREE.Material).dispose();
      });
      this.uiBubbleGroup = null;
    }
  }

  // ── F8: Overlay 3D ────────────────────────────────────

  /**
   * Muestra un grupo de overlay 3D frente a la cámara.
   * Mientras el overlay esté activo, los taps se delegan a group.onTap en lugar de onHotspot.
   */
  showOverlayGroup(group: THREE.Group & { onTap?: (obj: THREE.Object3D | null) => void }): void {
    if (this.overlayGroup) this.hideOverlayGroup();
    this.overlayGroup = group;
    this.scene.add(group);
  }

  hideOverlayGroup(): void {
    if (!this.overlayGroup) return;
    const g = this.overlayGroup;
    this.overlayGroup = null;
    this.scene.remove(g);
    g.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) (mat as THREE.Material).dispose();
    });
  }

  // ── Misc ─────────────────────────────────────────────

  setUiPaused(paused: boolean): void {
    this.pausedByUi = paused;
    if (paused) this.stop();
    else if (!document.hidden) this.start();
  }

  /**
   * F6a — Aplica un tier de calidad EN VIVO (sin reload).
   * Ajusta pixelRatio, shadowMap, fpsCap y conteo de burbujas de fondo.
   */
  applyQuality(tier: QualityTier): void {
    this.quality = tier;
    initAutoDegradation(tier, (next) => this.applyQuality(next));
    const profile = TIER_PROFILE[tier];
    // pixelRatio
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, tier === "ligera" ? 1.5 : 2));
    // sombras
    this.renderer.shadowMap.enabled = tier !== "ligera";
    // fpsCap
    this.fpsCap = profile.fpsCap;
    // burbujas de fondo: en ligera las apagamos
    if (this.bubbles) {
      this.bubbles.visible = tier !== "ligera";
    }
  }

  destroy(): void {
    this.stop();
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointermove", this.onPointerMoveForDrag);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.hideBubbles();
    this.clearScene();
    if (this.bubbles) {
      this.scene.remove(this.bubbles);
      this.bubbles.geometry.dispose();
      (this.bubbles.material as THREE.PointsMaterial).dispose();
      this.bubbles = undefined;
    }
    this.bubbleTexture?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private snapCamera(): void {
    this.camTarget.copy(this.camTargetGoal);
    this.zoom = this.zoomGoal;
  }

  private viewH(): number {
    const w = this.host.clientWidth;
    const h = Math.max(1, this.host.clientHeight);
    const a = w / h;
    const baseH = a < 0.9 ? 12.8 : 11.2;
    const minW = 6.0;
    if (a < 0.9 && baseH * a < minW) {
      return (minW / a) * this.zoom;
    }
    return baseH * this.zoom;
  }

  private resize(): void {
    const w = this.host.clientWidth;
    const h = Math.max(1, this.host.clientHeight);
    const a = w / h;
    const vh = this.viewH();
    this.camera.left = (-vh * a) / 2;
    this.camera.right = (vh * a) / 2;
    this.camera.top = vh / 2 + 0.8;
    this.camera.bottom = -vh / 2 + 0.8;
    this.camera.near = 1;
    this.camera.far = 120;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private placeCamera(): void {
    const r = 42;
    this.camera.position.set(
      this.camTarget.x + r * Math.cos(this.el) * Math.sin(this.az),
      this.camTarget.y + r * Math.sin(this.el),
      this.camTarget.z + r * Math.cos(this.el) * Math.cos(this.az),
    );
    this.camera.lookAt(this.camTarget);
  }

  private start(): void {
    if (this.running) return;
    this.running = true;
    this.clock.getDelta();
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      if (now - this.lastFrame < 1000 / this.fpsCap - 2) return;
      const elapsed = now - this.lastFrame;
      this.lastFrame = now;
      recordFrameMs(elapsed, this.quality);
      this.tick();
    };
    this.raf = requestAnimationFrame(loop);
  }

  private stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private tick(): void {
    const dt = this.clock.getDelta();
    const t = this.clock.elapsedTime;
    this.frame++;

    if (this.current && !this.reducedMotion) {
      for (const anim of this.current.animations) anim(t, dt);
    }

    // Dynamic bubbles
    if (this.dynamicBubbles.length > 0) {
      for (let i = this.dynamicBubbles.length - 1; i >= 0; i--) {
        const b = this.dynamicBubbles[i];
        b.life -= dt;
        if (b.life <= 0) {
          this.scene.remove(b.sprite);
          b.sprite.geometry.dispose();
          (b.sprite.material as THREE.SpriteMaterial).dispose();
          this.dynamicBubbles.splice(i, 1);
        } else {
          b.sprite.position.y += b.vy * dt;
          b.sprite.position.x += b.vx * dt + Math.sin(b.seed + b.life * b.wobbleSpeed) * b.wobbleAmp * dt;
          b.sprite.position.z += b.vz * dt + Math.cos(b.seed + b.life * b.wobbleSpeed) * b.wobbleAmp * dt;
          b.vx *= 0.95;
          b.vz *= 0.95;
          const progress = b.life / b.maxLife;
          (b.sprite.material as THREE.SpriteMaterial).opacity = progress * 0.85;
          const s = b.sprite.scale.x * (1 + 0.15 * dt);
          b.sprite.scale.set(s, s, 1);
        }
      }
    }

    // Burbujas flotantes siguen el camTarget (efecto subacuático continuo)
    if (this.bubbles && this.bubbleData.length > 0 && !this.reducedMotion) {
      this.bubbles.position.copy(this.camTarget);
      const posAttr = this.bubbles.geometry.getAttribute("position") as THREE.BufferAttribute;
      const array = posAttr.array as Float32Array;
      for (let i = 0; i < this.bubbleData.length; i++) {
        const data = this.bubbleData[i];
        let y = array[i * 3 + 1];
        let x = array[i * 3];
        let z = array[i * 3 + 2];
        y += dt * data.speed;
        const wobble = Math.sin(t * 1.8 + data.seed) * 0.007;
        x += wobble;
        z += Math.cos(t * 1.5 + data.seed) * 0.007;
        if (y > 7.5) {
          y = -1.0;
          x = (Math.random() - 0.5) * 15;
          z = (Math.random() - 0.5) * 15 - 1;
        }
        array[i * 3] = x;
        array[i * 3 + 1] = y;
        array[i * 3 + 2] = z;
      }
      posAttr.needsUpdate = true;
    }

    // Luz solar sigue al camTarget
    if (this.quality !== "ligera" && this.ambientLight) {
      this.ambientLight.intensity = 1.2 + Math.sin(t * 1.3) * 0.08;
    }
    // sunLight siempre sigue camTarget
    this.sunLight.position.set(
      this.camTarget.x + 4 + (this.quality !== "ligera" ? Math.sin(t * 0.8) * 0.3 : 0),
      16,
      this.camTarget.z + 9 + (this.quality !== "ligera" ? Math.cos(t * 0.8) * 0.3 : 0),
    );
    this.sunLight.target.position.copy(this.camTarget);
    this.sunLight.target.updateMatrixWorld();

    // Billboards siempre de cara a la cámara (yaw plano).
    if (this.current?.billboards) {
      for (const b of this.current.billboards) b.rotation.y = this.az;
    }
    // Burbujas UI: mantener yaw de cámara
    if (this.uiBubbleGroup) {
      this.uiBubbleGroup.rotation.y = this.az;
    }

    // Hover (desktop): raycast cada 3 frames.
    if (this.hoverFine && this.hoverNdc && this.frame % 3 === 0) {
      const root = this.stallRootAt(this.hoverNdc);
      if (root !== this.hoverRoot) {
        if (this.hoverRoot) this.fxFor(this.hoverRoot);
        this.hoverRoot = root;
        if (root) this.fxFor(root);
        this.renderer.domElement.style.cursor = root ? "pointer" : "";
      }
    }

    // Efectos de escala (hover + rebote).
    for (const [obj, st] of this.fx) {
      const targetK = obj === this.hoverRoot ? 1.05 : 1;
      st.k = this.reducedMotion ? targetK : st.k + (targetK - st.k) * 0.16;
      let env = 1;
      if (st.bounceStart >= 0) {
        const bt = t - st.bounceStart;
        if (bt < 0.7) env = 1 + Math.sin(bt * 18) * 0.09 * Math.exp(-bt * 5);
        else st.bounceStart = -1;
      }
      obj.scale.setScalar(st.base * st.k * env);
      if (obj !== this.hoverRoot && st.bounceStart < 0 && Math.abs(st.k - 1) < 0.002) {
        obj.scale.setScalar(st.base);
        this.fx.delete(obj);
      }
    }

    // Parallax sutil + lerp de enfoque.
    const noParallax = this.reducedMotion || this.cameraLocked;
    const parallax = noParallax ? 0 : 1;
    const targetAz = this.azBase + this.pointer.x * 0.09 * parallax;
    const targetEl = this.elBase - this.pointer.y * 0.05 * parallax;
    this.az += (targetAz - this.az) * 0.06;
    this.el += (targetEl - this.el) * 0.06;
    const prevZoom = this.zoom;
    this.camTarget.lerp(this.camTargetGoal, 0.08);
    this.zoom += (this.zoomGoal - this.zoom) * 0.08;
    if (Math.abs(this.zoom - prevZoom) > 1e-4) this.resize();
    this.placeCamera();

    // Wobble subacuático (desactivado con cameraLocked).
    if (!this.reducedMotion && !this.cameraLocked) {
      const wobbleSpeed = 1.4;
      const wobbleAmp = 0.025;
      const offsetX = Math.sin(t * wobbleSpeed) * wobbleAmp + Math.cos(t * wobbleSpeed * 0.6) * (wobbleAmp * 0.4);
      const offsetY = Math.cos(t * wobbleSpeed * 1.2) * wobbleAmp + Math.sin(t * wobbleSpeed * 0.5) * (wobbleAmp * 0.4);

      const w = this.host.clientWidth;
      const h = Math.max(1, this.host.clientHeight);
      const a = w / h;
      const vh = this.viewH();

      this.camera.left = (-vh * a) / 2 + offsetX;
      this.camera.right = (vh * a) / 2 + offsetX;
      this.camera.top = vh / 2 + 0.8 + offsetY;
      this.camera.bottom = -vh / 2 + 0.8 + offsetY;

      this.camera.up.set(Math.sin(t * 0.8) * 0.005, 1.0, 0.0).normalize();
      this.camera.updateProjectionMatrix();
    } else {
      this.camera.up.set(0, 1, 0);
    }

    this.renderer.render(this.scene, this.camera);

    for (const fn of this.onAfterRender) fn();
  }
}
