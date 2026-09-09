import * as THREE from "three";
import type { AreaId } from "@/state/worldState";

/**
 * HotspotAction — valor tipado que cada objeto 3D toca-ble lleva en
 * `userData.action`. Sustituye el string `userData.stallId` de F0.
 *
 * Usar `mark(obj, action)` para asignar y `legacyParse(stallId)` como
 * puente de compatibilidad mientras las escenas se migran.
 */
export type HotspotAction =
  | { kind: "area"; area: AreaId }
  | { kind: "spot"; area: AreaId; id: string }
  | { kind: "empty" }
  | { kind: "stall"; id: "fountain" | "reciclon" | "booster" | "adopcion" | "p2p" | "forja" }
  | { kind: "buy-booster"; itemId: number; currency: "axoficha" | "frijolito" }
  | { kind: "buy-egg"; itemId: number; currency: "axoficha" | "frijolito" }
  | { kind: "nest"; state: "locked" | "empty" | "egg" | "axo"; id?: number }
  | { kind: "decor"; slotId: string }
  | { kind: "mesa"; op: "host" }
  | { kind: "friend"; friendId: string; op?: "like" | "visit" | "invite" }
  | { kind: "basket" }
  | { kind: "podium" }
  | { kind: "gashapon" }
  | { kind: "salas" }
  | { kind: "bubble-close" };

/** Asigna la acción tipada al userData del objeto 3D. */
export function mark(obj: THREE.Object3D, action: HotspotAction): void {
  obj.userData.action = action;
}

/**
 * Convierte el string stallId legacy a HotspotAction.
 * Devuelve null si el string no tiene un patrón reconocido.
 */
export function legacyParse(stallId: string | undefined | null): HotspotAction | null {
  if (!stallId) return null;

  if (stallId === "reset-focus") return { kind: "empty" };
  if (stallId === "fountain") return { kind: "stall", id: "fountain" };
  if (stallId === "forja") return { kind: "stall", id: "forja" };
  if (stallId === "booster") return { kind: "stall", id: "booster" };
  if (stallId === "adopcion") return { kind: "stall", id: "adopcion" };
  if (stallId === "p2p") return { kind: "stall", id: "p2p" };
  if (stallId === "reciclon") return { kind: "stall", id: "reciclon" };
  if (stallId === "podio") return { kind: "podium" };
  if (stallId === "gashapon") return { kind: "gashapon" };
  if (stallId === "salas") return { kind: "salas" };
  if (stallId === "mesa-amigos") return { kind: "mesa", op: "host" };
  if (stallId === "canasta-amigos") return { kind: "basket" };

  if (stallId === "nido-vacio") return { kind: "nest", state: "empty" };
  if (stallId === "nido-bloqueado") return { kind: "nest", state: "locked" };

  if (stallId.startsWith("nido-huevo:")) {
    const id = Number(stallId.slice("nido-huevo:".length));
    return { kind: "nest", state: "egg", id: Number.isNaN(id) ? undefined : id };
  }
  if (stallId.startsWith("nido-axo:")) {
    const id = Number(stallId.slice("nido-axo:".length));
    return { kind: "nest", state: "axo", id: Number.isNaN(id) ? undefined : id };
  }

  if (stallId.startsWith("decor:")) {
    return { kind: "decor", slotId: stallId.slice("decor:".length) };
  }

  if (stallId.startsWith("trajinera:")) {
    return { kind: "friend", friendId: stallId.slice("trajinera:".length) };
  }

  if (stallId.startsWith("amigo-like:")) {
    return { kind: "friend", friendId: stallId.slice("amigo-like:".length), op: "like" };
  }
  if (stallId.startsWith("amigo-visita:")) {
    return { kind: "friend", friendId: stallId.slice("amigo-visita:".length), op: "visit" };
  }
  if (stallId.startsWith("amigo-")) {
    // amigo-invita:<id> o cualquier otro amigo-<op>:<id>
    const colon = stallId.indexOf(":");
    const friendId = colon >= 0 ? stallId.slice(colon + 1) : "";
    return { kind: "friend", friendId, op: "invite" };
  }

  if (stallId.startsWith("buy-booster:")) {
    const parts = stallId.split(":");
    const itemId = Number(parts[1]);
    const currency = parts[2] === "frijolito" ? "frijolito" : "axoficha";
    return { kind: "buy-booster", itemId: Number.isNaN(itemId) ? 0 : itemId, currency };
  }
  if (stallId.startsWith("buy-egg:")) {
    const parts = stallId.split(":");
    const itemId = Number(parts[1]);
    const currency = parts[2] === "frijolito" ? "frijolito" : "axoficha";
    return { kind: "buy-egg", itemId: Number.isNaN(itemId) ? 0 : itemId, currency };
  }

  return null;
}
