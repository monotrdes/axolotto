"use client";

import "./campaign-pack-reveal.css";
import { useEffect, useRef, useState } from "react";
import { CardArt, Dialog } from "./CampaignPrimitives";
import AxolotitoSprite from "./AxolotitoSprite";
import { companionRecipe } from "./AxolotitoEditor";
import type { Axo, Card } from "./types";

export type Pack = { id: string; title: string; status: string; card_count: number };
export type PackCopy = {
  identity_number: number;
  name: string;
  serial_number: number;
  finish?: "standard" | "holographic";
};
export type RevealedCopy = PackCopy & { isNew: boolean };
export type PackOpening = { stage: "revealing" | "summary"; index: number; copies: RevealedCopy[] };

export function PackArt() {
  return <div className="booster-art" aria-hidden="true">
    {/* Static art is pre-sized for the web and the approved logo remains a separate vector. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className="booster-wrapper" src="/brand/sobrecito-lunar.webp" alt="" />
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className="booster-logo" src="/brand/carta-01.svg" alt="" />
    <span className="booster-edition">FESTIVAL LUNAR</span>
  </div>;
}

export function PackRoom({ packs, opened, coins, busy, onBuy, onSelect }: {
  packs: Pack[];
  opened: number;
  coins: { balance: number; pack_cost: number; purchasable: boolean };
  busy: boolean;
  onBuy: () => void;
  onSelect: (pack: Pack) => void;
}) {
  return <section className="booster-room">
    <header className="booster-room-title"><h2>Sobrecitos</h2><span>{coins.balance} monedas</span></header>
    <div className="booster-shelf">
      <PackArt />
      <div>
        <h3>{packs.length ? `${packs.length} por abrir` : "Tu mesa de apertura"}</h3>
        <p>Cinco cartas por sobre. Descubre cartas nuevas o reúne copias para tus tablas.</p>
        {packs.length > 0 && <div className="booster-queue" aria-label="Sobrecitos cerrados">
          {packs.map(pack => <button key={pack.id} type="button" disabled={busy} onClick={() => onSelect(pack)}>
            <span>{pack.title}</span><strong>Abrir →</strong>
          </button>)}
        </div>}
      </div>
    </div>
    <section className="booster-acquire">
      <div><h3>Consigue un sobre base</h3><p>Se paga con monedas que ganas al jugar.</p>
      {coins.balance < coins.pack_cost && <p>Te faltan <strong>{coins.pack_cost - coins.balance} monedas</strong>.</p>}</div>
      <button className="primary" type="button" disabled={busy || !coins.purchasable} onClick={onBuy}>
        Canjear por {coins.pack_cost} monedas
      </button>
    </section>
    <p className="journey-fine">{opened} abiertos · Los sobres ganados en la campaña pueden incluir una carta holográfica.</p>
  </section>;
}

export function PackReveal({ selected, opening, busy, error, cardFor, onOpen, onAdvance, onClose, companion, effects, onReturnToMap }: {
  selected: Pack;
  opening: PackOpening | null;
  busy: boolean;
  error: string;
  cardFor: (number: number) => Card | undefined;
  onOpen: () => void;
  onAdvance: () => void;
  onClose: () => void;
  companion?: Axo;
  effects: boolean;
  onReturnToMap?: () => void;
}) {
  const [started, setStarted] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const revealedCount = started && opening ? opening.index + 1 : 0;
  const copy = opening?.copies[revealedCount - 1];
  const rare = copy?.finish === "holographic";

  useEffect(() => () => { void audio.current?.close(); }, []);
  useEffect(() => {
    const context = audio.current;
    if (opening?.stage !== "revealing" || !copy || !effects || !context || context.state !== "running") return;
    const notes = rare ? [523, 659, 784, 1047] : [587, 784];
    notes.forEach((frequency, index) => {
      const time = context.currentTime + index * .065;
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.frequency.setValueAtTime(frequency, time);
      gain.gain.setValueAtTime(.001, time);
      gain.gain.exponentialRampToValueAtTime(rare ? .11 : .055, time + .02);
      gain.gain.exponentialRampToValueAtTime(.001, time + .21);
      tone.connect(gain).connect(context.destination);
      tone.start(time);
      tone.stop(time + .22);
    });
  }, [copy, effects, opening?.stage, rare]);
  function start() {
    if (effects && typeof AudioContext !== "undefined") {
      try {
        audio.current ??= new AudioContext();
        void audio.current.resume().catch(() => undefined);
      } catch { /* Opening remains available without audio. */ }
    }
    onOpen();
  }
  return <Dialog title={opening?.stage === "summary" ? "Cartas obtenidas" : "Abre tu sobrecito"} onClose={() => { if (!busy) onClose(); }}>
    <div className={busy && !opening ? "booster-reveal is-opening" : "booster-reveal"}>
      {opening?.stage !== "summary" && <p className="pack-selected-title">{selected.title}</p>}
      {!opening ? <>
        <PackArt />
        <button type="button" className="primary" disabled={busy} onClick={start}>{busy ? "Abriendo…" : "Romper el sello"}</button>
      </> : opening.stage === "revealing" && opening.copies.length > 0 ? <>
        <ol className="pack-reveal-cards" aria-label="Cartas del sobre">
          {opening.copies.map((item, index) => <li key={index}>
            {index < revealedCount
              ? <div className={`pack-face${item.finish === "holographic" ? " holo-card" : ""}`}><CardArt card={cardFor(item.identity_number)} /></div>
              : <div role="img" aria-label={`Carta ${index + 1} boca abajo`}><CardBack /></div>}
          </li>)}
        </ol>
        <p className="pack-reveal-progress" role="status">
          <strong>{revealedCount} de {opening.copies.length} cartas reveladas</strong>
          {copy && <span>{copy.name} · {rare ? "Holográfica · " : ""}{copy.isNew ? "Nueva en tu álbum" : "Otra copia"}</span>}
        </p>
        {companion && <div className="pack-reaction">
          <AxolotitoSprite recipe={companionRecipe(companion)}
            mood={rare ? "winning" : copy?.isNew ? "surprised" : "focused"} label={companion.name} />
        </div>}
        <button className="primary" type="button" disabled={busy} onClick={() => {
          if (!started) setStarted(true);
          else onAdvance();
        }}>{revealedCount === opening.copies.length ? "Ver resumen" : revealedCount === 0 ? "Revelar primera carta" : "Revelar siguiente carta"}</button>
      </> : <>
        <p>{opening.copies.filter(item => item.isNew).length} nuevas en el álbum · {opening.copies.filter(item => item.finish === "holographic").length} holográficas</p>
        <ul className="booster-summary">{opening.copies.map((item, index) => <li key={index}>
          <div className={item.finish === "holographic" ? "holo-card" : undefined}><CardArt card={cardFor(item.identity_number)} /></div>
          <small>{item.finish === "holographic" ? "✦ Holográfica" : item.isNew ? "Nueva" : "Copia"}</small>
        </li>)}</ul>
        {onReturnToMap && <button type="button" className="primary" disabled={busy} onClick={onReturnToMap}>Volver al mapa</button>}
        <button type="button" className={onReturnToMap ? undefined : "primary"} disabled={busy} onClick={onClose}>Volver a mis sobres</button>
      </>}
      {error && <p role="alert" className="journey-error">{error}</p>}
    </div>
  </Dialog>;
}

function CardBack() {
  return <div className="pack-card-back">
    {/* The decorative SVG is served directly in the static export. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/brand/carta-01.svg" alt="" />
  </div>;
}
