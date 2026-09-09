import * as THREE from "three";
import type { World3DScene, SceneAnimation, StallFocus } from "./ThreeWorldEngine";
import type { AxolotitoData } from "@/types/axolotito";
import type { AmigoData } from "@/services/mapBackendAxolotito";
import type { CaveStatusData, DecoracionesData } from "@/types/santuario";
import { mark } from "./hotspots";
import type { AreaId } from "@/state/worldState";
import type { MochilaInventory } from "./MochilaScene3D";

/** Offset X de cada área en el diorama continuo. */
const AREA_OFFSET: Record<AreaId, number> = {
  santuario: -22,
  piramide: 0,
  tianguis: 22,
};

/** Focus de reposo de cada área (cámara centrada, sin zoom). */
const AREA_HOME_Z = -0.4;
const AREA_ZOOM = 1;

export interface WorldSceneDeps {
  axolotitos?: AxolotitoData[];
  amigos?: AmigoData[];
  caveStatus?: CaveStatusData | null;
  decoraciones?: DecoracionesData | null;
  podio?: AxolotitoData[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  storeItems?: any[];
  qualityTier?: string;
}

export interface WorldScene3DHandle extends World3DScene {
  setAxolotitos(data: AxolotitoData[]): void;
  setPodio(data: AxolotitoData[]): void;
  setVipTier?(tier: string | null): void;
  setAmigos(amigos: AmigoData[]): void;
  setCaveStatus(status: CaveStatusData): void;
  setDecoraciones(data: DecoracionesData): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setStoreItems(items: any[]): void;
  setShopActive(stallId: string, active: boolean): void;
  setAreaVisible(area: AreaId, visible: boolean): void;
  toggleActionBubbles?(friendId: string): void;
  /** F2: pasa el motor al Santuario para que use engine.showBubbles en vez de geometría propia. */
  attachEngine?(engine: import("./ThreeWorldEngine").ThreeWorldEngine): void;
  /** F3: actualiza el inventario del petate diegético. */
  setInventory?(inv: MochilaInventory): void;
  /** F3: abre/cierra el álbum en abanico. */
  openAlbum?(page?: number): void;
  closeAlbum?(): void;
  setAlbumPage?(page: number): void;
  // F4: Cenote de salas
  setDraftMode?(on: boolean): void;
  setDraft?(draft: import("@/state/worldState").PlayDraft): void;
  setCenoteAxolotitos?(axos: AxolotitoData[]): void;
  setCenoteBoards?(boards: { id: number; name: string; card_ids: number[] }[]): void;
  setCenoteRooms?(lobby: import("./CenoteScene3D").LobbyRoom[], playerRooms: import("./CenoteScene3D").LobbyRoom[]): void;
  setLobbyState?(s: import("./CenoteScene3D").LobbyState | null): void;
  /** F5: mesa object para WorldAnchor del DOM de partida. */
  getMesaObject?(): import("three").Object3D | null;
  /** F5: API de partida en 3D — delega a CenoteScene3D. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setTable?(seats: { axoId: number | string; name: string; isBot: boolean; dna?: any; marks?: number }[]): void;
  setMarks?(axoId: number | string, n: number): void;
  reactAt?(axoId: number | string, emoji: string): void;
  setGriton?(cardEmoji: string | null): void;
}

/**
 * Construye el diorama continuo: las 3 escenas 3D en un solo grupo,
 * posicionadas en x = -22 / 0 / +22.
 *
 * stallFocus incluye "area:santuario" | "area:piramide" | "area:tianguis"
 * para que la cámara navegue sin cortina.
 */
export async function buildWorldScene3D(deps: WorldSceneDeps = {}): Promise<WorldScene3DHandle> {
  const { configurePaperStyle } = await import("./paperPrimitives");
  const isLigera = deps.qualityTier === "ligera";
  configurePaperStyle({ grain: !isLigera });

  // Construir Pirámide primero (más rápido, en el área inicial).
  const { buildPiramideScene3D } = await import("./PiramideScene3D");
  const piramide = buildPiramideScene3D();
  piramide.group.position.x = AREA_OFFSET.piramide;
  if (deps.podio?.length) piramide.setPodio(deps.podio);
  if (deps.axolotitos?.length) piramide.setAxolotitos(deps.axolotitos);
  markAreaHotspots(piramide, "piramide");

  // Raíz
  const rootGroup = new THREE.Group();
  rootGroup.add(piramide.group);

  const hotspots: THREE.Object3D[] = [...piramide.hotspots];
  const billboards: THREE.Object3D[] = [...(piramide.billboards ?? [])];
  const animations: SceneAnimation[] = [];
  // Animaciones de Pirámide
  animations.push(...piramide.animations);

  const stallFocus: Record<string, StallFocus> = buildAreaFoci();
  // Copiar stallFocus de la Pirámide con offset
  copyFoci(piramide.stallFocus, AREA_OFFSET.piramide, stallFocus);

  let santuario: (World3DScene & {
    setAxolotitos(d: AxolotitoData[]): void;
    setAmigos(d: AmigoData[]): void;
    setCaveStatus(d: CaveStatusData): void;
    setDecoraciones(d: DecoracionesData): void;
    toggleActionBubbles?(id: string): void;
    attachEngine?(engine: import("./ThreeWorldEngine").ThreeWorldEngine): void;
  }) | null = null;

  let mochilaScene: import("./MochilaScene3D").MochilaScene3D | null = null;
  let engineRef: import("./ThreeWorldEngine").ThreeWorldEngine | null = null;

  let tianguis: (World3DScene & {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setStoreItems(items: any[]): void;
    setShopActive(stallId: string, active: boolean): void;
  }) | null = null;

  // Carga diferida de Santuario y Tianguis
  const loadRest = async () => {
    // Santuario
    const { buildSantuarioScene3D } = await import("./SantuarioScene3D");
    santuario = buildSantuarioScene3D() as typeof santuario;
    santuario!.group.position.x = AREA_OFFSET.santuario;
    if (deps.caveStatus) santuario!.setCaveStatus(deps.caveStatus);
    if (deps.decoraciones) santuario!.setDecoraciones(deps.decoraciones);
    santuario!.setAxolotitos(deps.axolotitos ?? []);
    santuario!.setAmigos(deps.amigos ?? []);
    markAreaHotspots(santuario!, "santuario");
    santuario!.group.visible = areaVisible.santuario;
    rootGroup.add(santuario!.group);
    for (const h of santuario!.hotspots) hotspots.push(h);
    for (const b of santuario!.billboards ?? []) billboards.push(b);
    copyFoci(santuario!.stallFocus, AREA_OFFSET.santuario, stallFocus);
    animations.push(...santuario!.animations);

    // F3: Petate diegético en el Santuario
    const { MochilaScene3D } = await import("./MochilaScene3D");
    const tier = (deps.qualityTier ?? "media") as import("./qualityTier").QualityTier;
    // engineRef puede no estar aún si attachEngine no se llamó — se instancia con un stub
    const eng = engineRef ?? ({} as import("./ThreeWorldEngine").ThreeWorldEngine);
    mochilaScene = new MochilaScene3D(eng, tier);
    // Añadir al grupo del santuario (ya desplazado por AREA_OFFSET.santuario en x)
    santuario!.group.add(mochilaScene.group);
    // Registrar hotspots del petate
    hotspots.push(mochilaScene.group);
    // Registrar animación
    animations.push(mochilaScene.animate);
    // stallFocus del petate (coords locales x=2.4 z=2.4 dentro del santuario)
    stallFocus["mochila"] = {
      x: AREA_OFFSET.santuario + 2.4,
      z: 2.4,
      zoom: 0.5,
    };

    // Tianguis
    const { buildTianguisScene3D } = await import("./TianguisScene3D");
    const visitantes = (deps.axolotitos ?? [])
      .filter((a) => !a.isEgg)
      .slice(0, 4)
      .map((a) => ({
        skinColor: a.skinColor,
        seed: [...a.id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 9973, 7),
      }));
    tianguis = buildTianguisScene3D({ visitantes }) as typeof tianguis;
    tianguis!.group.position.x = AREA_OFFSET.tianguis;
    if (deps.storeItems?.length) tianguis!.setStoreItems(deps.storeItems);
    markAreaHotspots(tianguis!, "tianguis");
    tianguis!.group.visible = areaVisible.tianguis;
    rootGroup.add(tianguis!.group);
    for (const h of tianguis!.hotspots) hotspots.push(h);
    for (const b of tianguis!.billboards ?? []) billboards.push(b);
    copyFoci(tianguis!.stallFocus, AREA_OFFSET.tianguis, stallFocus);
    animations.push(...tianguis!.animations);
  };

  if (typeof requestIdleCallback !== "undefined") {
    requestIdleCallback(() => { void loadRest(); });
  } else {
    setTimeout(() => { void loadRest(); }, 0);
  }

  // En tier ligera: visibilidad adaptativa por área (santuario/tianguis se aplica en loadRest)
  const areaVisible: Record<AreaId, boolean> = {
    santuario: !isLigera,
    piramide: true,
    tianguis: !isLigera,
  };

  function setAreaVisible(area: AreaId, visible: boolean) {
    areaVisible[area] = visible;
    if (area === "piramide") piramide.group.visible = visible;
    if (area === "santuario" && santuario) santuario.group.visible = visible;
    if (area === "tianguis" && tianguis) tianguis.group.visible = visible;
  }

  const handle: WorldScene3DHandle = {
    group: rootGroup,
    get hotspots() { return hotspots; },
    get billboards() { return billboards; },
    get animations() { return animations; },
    stallFocus,

    setAreaVisible,

    setAxolotitos(data) {
      piramide.setAxolotitos(data);
      santuario?.setAxolotitos(data);
    },
    setPodio(data) { piramide.setPodio(data); },
    setVipTier(tier) { piramide.setVipTier(tier); },
    setAmigos(amigos) { santuario?.setAmigos(amigos); },
    setCaveStatus(status) { santuario?.setCaveStatus(status); },
    setDecoraciones(data) { santuario?.setDecoraciones(data); },
    setStoreItems(items) {
      if (tianguis) tianguis.setStoreItems(items);
    },
    setShopActive(stallId, active) {
      if (tianguis) tianguis.setShopActive(stallId, active);
    },
    toggleActionBubbles(friendId) {
      santuario?.toggleActionBubbles?.(friendId);
    },
    attachEngine(engine) {
      engineRef = engine;
      // Retroalimentar el motor a MochilaScene3D si ya fue creada
      if (mochilaScene) (mochilaScene as unknown as { engine: typeof engine }).engine = engine;
      santuario?.attachEngine?.(engine);
      // F4: también pasa el motor al Cenote para showBubbles
      piramide.attachEngineToCenote(engine);
    },
    setInventory(inv) {
      mochilaScene?.setInventory(inv);
    },
    openAlbum(page) {
      mochilaScene?.openAlbum(page);
    },
    closeAlbum() {
      mochilaScene?.closeAlbum();
    },
    setAlbumPage(page) {
      mochilaScene?.setAlbumPage(page);
    },
    // F4: Cenote API — delegated to piramide
    setDraftMode(on) { piramide.setDraftMode(on); },
    setDraft(draft) { piramide.setDraft(draft); },
    setCenoteAxolotitos(axos) { piramide.setCenoteAxolotitos(axos); },
    setCenoteBoards(boards) { piramide.setCenoteBoards(boards); },
    setCenoteRooms(lobby, playerRooms) { piramide.setCenoteRooms(lobby, playerRooms); },
    setLobbyState(s) { piramide.setLobbyState(s); },
    // F5: mesa object + partida en 3D
    getMesaObject() { return piramide.getMesaObject?.() ?? null; },
    setTable(seats) { piramide.setTable?.(seats); },
    setMarks(axoId, n) { piramide.setMarks?.(axoId, n); },
    reactAt(axoId, emoji) { piramide.reactAt?.(axoId, emoji); },
    setGriton(cardEmoji) { piramide.setGriton?.(cardEmoji); },
    dispose() {
      mochilaScene?.dispose();
      piramide.dispose();
      santuario?.dispose();
      tianguis?.dispose();
    },
  };

  return handle;
}

/** Construye los stallFocus de las 3 áreas (clave "area:X"). */
function buildAreaFoci(): Record<string, StallFocus> {
  const foci: Record<string, StallFocus> = {};
  for (const [area, offsetX] of Object.entries(AREA_OFFSET) as [AreaId, number][]) {
    foci[`area:${area}`] = { x: offsetX, z: AREA_HOME_Z, zoom: AREA_ZOOM };
  }
  return foci;
}

/**
 * Copia los stallFocus de una sub-escena al mapa global,
 * desplazando x por el offset de la escena.
 */
function copyFoci(
  src: Record<string, StallFocus>,
  offsetX: number,
  dst: Record<string, StallFocus>,
): void {
  for (const [key, f] of Object.entries(src)) {
    dst[key] = { x: f.x + offsetX, z: f.z, zoom: f.zoom };
  }
}

/**
 * Marca el grupo raíz de una sub-escena con userData.action = { kind:"area", area }
 * para que el motor resuelva el área al tocar espacio vacío.
 */
function markAreaHotspots(
  scene: World3DScene,
  _area: AreaId,

): void {
  // Marcar el grupo raíz de la escena para que un tap en espacio vacío
  // de esa área devuelva al home del área.
  mark(scene.group, { kind: "area", area: _area as AreaId });
}
