"use client";
import { useState, type CSSProperties } from "react";
import { Maximize, ZoomIn } from "lucide-react";
import { campaignCardImage, CardArt, Dialog } from "./CampaignPrimitives";
import type { Card } from "./types";

type PosterCard = { number: number; name: string; discovered: boolean };
type Placement = readonly [number: number, x: number, y: number, width: number, flip?: boolean];

const scenes: { id: string; name: string; top: number; figures: readonly Placement[] }[] = [
  { id: "cielo", name: "Cielo", top: 0, figures: [
    [46, 21, 8, 19], [35, 60, 10, 13], [23, 84, 6, 17],
  ] },
  { id: "templo", name: "Plaza Lunar", top: 21, figures: [
    [21, 83, 25, 15], [47, 85, 30, 13], [43, 66, 24, 12],
    [3, 25, 25, 13], [4, 39, 27, 13, true], [51, 16, 31, 12],
    [14, 58, 30, 14], [42, 73, 33, 13, true], [17, 25, 35, 13],
    [32, 43, 35, 15], [27, 59, 35, 10],
  ] },
  { id: "milpa", name: "Milpa y jardín", top: 36, figures: [
    [15, 35, 41, 17], [22, 47, 42, 11], [52, 53, 44, 13, true],
    [34, 79, 37, 15, true], [37, 23, 46, 13], [39, 12, 43, 12, true],
    [45, 69, 44, 13, true], [33, 81, 48, 12], [40, 91, 44, 12],
  ] },
  { id: "mercado", name: "Mercado", top: 49, figures: [
    [7, 21, 54, 14], [38, 34, 58, 14, true], [8, 13, 60, 11],
    [9, 50, 55, 13], [10, 53, 61, 13], [11, 26, 65, 11],
    [28, 66, 58, 13], [30, 43, 65, 13], [26, 74, 54, 12],
    [36, 87, 56, 15, true], [44, 62, 64, 11], [29, 75, 66, 13, true],
    [53, 88, 64, 11],
  ] },
  { id: "muelle", name: "Muelle de la feria", top: 68, figures: [
    [16, 12, 69, 12], [31, 27, 72, 13], [54, 34, 74, 15, true],
    [5, 64, 70, 13], [12, 68, 75, 14, true], [2, 50, 70, 11],
    [18, 55, 79, 11], [13, 35, 78, 12], [49, 12, 64, 14],
  ] },
  { id: "mar", name: "Bahía", top: 84, figures: [
    [25, 26, 87, 17], [50, 48, 93, 20, true],
  ] },
  { id: "rio", name: "Río y manantial", top: 74, figures: [
    [48, 82, 74, 17], [24, 42, 80, 13], [41, 60, 81, 11, true],
    [19, 41, 75, 12], [20, 54, 74, 12, true], [1, 73, 79, 19],
    [6, 86, 84, 16, true],
  ] },
];
const figureCount = scenes.reduce((count, scene) => count + scene.figures.length, 0);

export default function CollectionPoster({ cards, cardFor }: {
  cards: PosterCard[];
  cardFor: (number: number) => Card | undefined;
}) {
  const [zoom, setZoom] = useState(false);
  const [selected, setSelected] = useState<PosterCard>();
  const owned = new Set(cards.filter(card => card.discovered).map(card => card.number));
  const cardsByNumber = new Map(cards.map(card => [card.number, card]));
  return (
    <section className="collection-poster" aria-labelledby="collection-poster-heading">
      <header className="collection-poster-toolbar">
        <div>
          <h2 id="collection-poster-heading">El Gran Canto</h2>
          <p>{owned.size === figureCount ? "¡El elenco está completo!" : "Descubre cartas para llenar el póster de color."}</p>
        </div>
        <button type="button" onClick={() => setZoom(value => !value)}
          aria-pressed={zoom} aria-controls="gran-canto-scroll">
          {zoom ? <Maximize size={16} aria-hidden="true" /> : <ZoomIn size={16} aria-hidden="true" />}
          {zoom ? "Vista completa" : "Acercar"}
        </button>
      </header>
      <label className="poster-scene-picker">
        <span>Ir a una escena</span>
        <select defaultValue="" onChange={event => {
          if (event.currentTarget.value) {
            document.getElementById(`gran-canto-${event.currentTarget.value}`)?.scrollIntoView({ block: "start", inline: "nearest" });
            event.currentTarget.value = "";
          }
        }}>
          <option value="" disabled>Elige una escena</option>
          {[...scenes].sort((a, b) => a.top - b.top).map(scene => <option value={scene.id} key={scene.id}>{scene.name}</option>)}
        </select>
      </label>
      <div id="gran-canto-scroll" className="collection-poster-scroll" tabIndex={zoom ? 0 : undefined}
        aria-label={zoom ? "Póster ampliado. Desplázate para explorarlo." : undefined}>
        <div className={`collection-poster-stage${zoom ? " zoomed" : ""}`}>
          <img src="/campaign-v3/gran-canto-mundo.webp" className="collection-poster-landscape" alt="" draggable={false} />
          {scenes.map(scene => <div key={scene.id} role="group" aria-label={scene.name}>
            <div id={`gran-canto-${scene.id}`} className="poster-scene-anchor" style={{ top: `${scene.top}%` }} />
            {[...scene.figures].sort((a, b) => a[2] - b[2] || a[1] - b[1]).map(([number, x, y, width, flip]) => {
            const card = cardsByNumber.get(number);
            if (!card) return null;
            const style = {
              left: `${x}%`, top: `${y}%`, width: `${width}%`,
              "--poster-facing": flip ? -1 : 1,
            } as CSSProperties;
            return <button type="button" key={number} style={style} onClick={() => setSelected(card)}
              className={`collection-poster-figure ${card.discovered ? "revealed" : "silhouette"}`}
              aria-label={card.discovered ? card.name : `Personaje ${number} por descubrir`}>
              <img src={campaignCardImage(number)} alt="" draggable={false} />
            </button>;
            })}
          </div>)}
        </div>
      </div>
      {selected && <Dialog title={selected.discovered ? selected.name : `Personaje ${selected.number} por descubrir`}
        onClose={() => setSelected(undefined)}>
        {selected.discovered && <div className="collection-poster-dialog-card"><CardArt card={cardFor(selected.number)} /></div>}
        <p>{selected.discovered ? "Ya forma parte de tu póster." : "Su silueta se llenará de color cuando descubras esta carta."}</p>
      </Dialog>}
    </section>
  );
}
