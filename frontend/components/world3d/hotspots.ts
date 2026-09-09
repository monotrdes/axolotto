import * as THREE from "three";
import type { AreaId } from "@/state/worldState";

/**
 * HotspotAction — valor tipado que cada objeto 3D toca-ble lleva en
 * `userData.action`.
 *
 * Usar `mark(obj, action)` para asignar la acción.
 */
export type HotspotAction =
  | { kind: "area"; area: AreaId }
  | { kind: "spot"; area: AreaId; id: string }
  | { kind: "empty" }
  | { kind: "stall"; id: "fountain" | "reciclon" | "booster" | "adopcion" | "p2p" | "forja" | "forja-yunque" }
  | { kind: "buy-booster"; itemId: number; currency: "axoficha" | "frijolito" }
  | { kind: "buy-egg"; itemId: number; currency: "axoficha" | "frijolito" }
  // F2: menú contextual de sobre (muestra burbujas de moneda + odds)
  | { kind: "pack-menu"; itemId: number }
  // F2: tabla de odds de un sobre
  | { kind: "odds"; itemId: number }
  // F2: reciclón directo
  | { kind: "reciclon"; op: "recycle"; cardId: number; quantity: number; label: string }
  | { kind: "reciclon"; op: "redeem"; targetCardId: number; label: string }
  // F2: forja
  | { kind: "forge"; op: "melt"; cardId: number; isFirstEdition: boolean; label: string }
  | { kind: "forge"; op: "forge"; targetCardId: number; label: string }
  // F2: P2P
  | { kind: "p2p"; op: "buy" | "cancel"; listingId: number; listingKind: "inventory" | "board"; label: string }
  | { kind: "nest"; state: "locked" | "empty" | "egg" | "axo"; id?: number }
  | { kind: "decor"; slotId: string }
  | { kind: "mesa"; op: "host" }
  | { kind: "friend"; friendId: string; op?: "like" | "visit" | "invite" }
  | { kind: "basket" }
  | { kind: "podium" }
  | { kind: "gashapon" }
  | { kind: "salas" }
  | { kind: "bubble-close" }
  // F3: Mochila diegética
  | { kind: "album" }
  | { kind: "album-page"; page: number }
  | { kind: "card"; cardId: number; inventoryId?: number }
  | { kind: "board"; boardId: number; op?: "pick" | "unpick" | "noop" }
  | { kind: "board-new" }
  | { kind: "slot-unlock" }
  | { kind: "pack"; itemId: number }
  | { kind: "staking" }
  // F4: Cenote de salas
  | { kind: "axo"; axoId: string | number; op: "pick" }
  | { kind: "axo-unavailable"; axoId: string | number; axoState: string }
  | { kind: "mode-menu" }
  | { kind: "room"; room: "rookie" | "champion" }
  | { kind: "multiplier"; value: number }
  | { kind: "hosted-room"; roomId: number; op: "join" }
  | { kind: "lobby-self"; ready: boolean; roomId: number }
  | { kind: "lobby-kick"; axolotitoId: number; roomId: number }
  | { kind: "lobby-start"; roomId: number }
  | { kind: "focus-mochila" }
  | { kind: "play" }
  // F4: acciones de burbujas internas del cenote
  | { kind: "set-mode"; mode: "cpu" | "solo" | "multi-auto" | "multi-manual" | "hosted-host" }
  | { kind: "lobby-toggle-ready"; ready: boolean; roomId: number }
  | { kind: "lobby-leave"; roomId: number }
  | { kind: "axo-feed"; axoId: string | number; food: "pellet" | "shrimp" }
  | { kind: "axo-sleep"; axoId: string | number }
  | { kind: "axo-wake"; axoId: string | number }
  | { kind: "axo-settle"; axoId: string | number }
  | { kind: "axo-recall"; axoId: string | number };

/** Asigna la acción tipada al userData del objeto 3D. */
export function mark(obj: THREE.Object3D, action: HotspotAction): void {
  obj.userData.action = action;
}

