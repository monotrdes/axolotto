"use client";

import { useState } from "react";
import AxolotitoSprite, { makeSpriteRecipe, SPRITE_OPTIONS, type SpriteRecipe } from "./AxolotitoSprite";
import { Dialog } from "./CampaignPrimitives";
import type { Api, Axo } from "./types";

export function companionRecipe(axo: Axo) {
  return axo.sprite ?? makeSpriteRecipe(`axolotto-v1:${axo.id}`, axo.appearance);
}

export default function AxolotitoEditor({ axo, api, onClose, onSaved, previewAccessory }: {
  axo: Axo;
  api: Api;
  onClose: () => void;
  onSaved: (recipe: SpriteRecipe) => void;
  previewAccessory?: number;
}) {
  const accessories = axo.accessories ?? [0, companionRecipe(axo).accessory];
  const [draft, setDraft] = useState(() => ({
    ...companionRecipe(axo),
    ...(previewAccessory !== undefined && accessories.includes(previewAccessory) ? { accessory: previewAccessory } : {}),
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ sprite: SpriteRecipe }>(`/campaign-journey/axolotitos/${axo.id}/sprite`, "PUT", draft);
      onSaved(result.sprite);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No pudimos guardar el accesorio.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title={`Guardarropa de ${axo.name}`} onClose={() => { if (!busy) onClose(); }}>
      <AxolotitoSprite recipe={draft} className="companion-preview" label={axo.name} />
      <p>Los rasgos de tu Axolotito son permanentes. Puedes cambiar sus accesorios cuando quieras.</p>
      <div className="companion-options">
        {Array.from(new Set(accessories)).map(index => (
          <button key={index} type="button" disabled={busy} aria-pressed={draft.accessory === index}
            className={draft.accessory === index ? "primary" : undefined}
            onClick={() => setDraft(previous => ({ ...previous, accessory: index }))}>
            {index === 3 ? "Corona lunar" : SPRITE_OPTIONS.accessory[index]}
          </button>
        ))}
      </div>
      {!accessories.includes(1) && <p>Gana el nivel 3 para desbloquear la Flor del Manantial.</p>}
      {!accessories.includes(3) && <p>Completa el Festival Lunar para conseguir la corona.</p>}
      <div className="companion-actions">
        <button type="button" className="primary" disabled={busy} onClick={() => void save()}>{busy ? "Guardando…" : "Equipar accesorio"}</button>
      </div>
      {error && <p role="alert" className="journey-error">{error}</p>}
    </Dialog>
  );
}
