"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Shuffle, Trash2 } from "lucide-react";
import { CardArt } from "./CampaignPrimitives";
import type { Card } from "./types";
import "./board-workshop.css";

export const BOARD_NAMES = [
  "La Suertuda", "La Ganadora", "La Cantada", "La de las Cuatro Esquinas",
  "La Estrellita", "La de la Luna",
];

export function luckyBoardName(previous?: string) {
  const names = BOARD_NAMES.filter(name => name !== previous);
  return names[Math.floor(Math.random() * names.length)];
}

const CARDS_PER_PAGE = 12;

type Entry = { id: string; card: { number: number; name: string }; finish?: string; fusion_power?: string };

function variant(entry: Entry) {
  if (entry.fusion_power) return entry.card.number === 1 ? "Resaltar mi figura" : "Buscar carta cantada";
  return entry.finish === "holographic" ? "Holográfica" : "";
}

function shuffledBoard(entries: Entry[]) {
  for (let index = entries.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [entries[index], entries[other]] = [entries[other], entries[index]];
  }
  return entries.slice(0, 16).map(entry => entry.id);
}

export default function BoardWorkshop({ available, cardFor, slots, setSlots, name, setName, busy, error, save, onClose, onPacks }: {
  available: Entry[];
  cardFor: (number: number) => Card | undefined;
  slots: (string | null)[];
  setSlots: (slots: (string | null)[]) => void;
  name: string;
  setName: (name: string) => void;
  busy: boolean;
  error: string;
  save: () => void;
  onClose: () => void;
  onPacks: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const restoreSlot = useRef<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [destination, setDestination] = useState<number | null>(null);
  const [confirmSeal, setConfirmSeal] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [moving, setMoving] = useState(false);
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState("");
  const entries = new Map(available.map(entry => [entry.id, entry]));
  const placed = slots.map(id => id ? entries.get(id) : undefined);
  const chosen = new Set(placed.flatMap(entry => entry ? [entry.card.number] : []));
  const distinct = new Map<number, Entry>();
  const variants = new Map<string, Entry>();
  for (const entry of available) {
    if (!distinct.has(entry.card.number) || !variant(entry)) distinct.set(entry.card.number, entry);
    const key = `${entry.card.number}:${variant(entry)}`;
    if (!variants.has(key)) variants.set(key, entry);
  }
  const total = distinct.size;
  const filled = chosen.size;
  const empty = placed.findIndex(entry => !entry);
  const selectingCard = destination !== null;
  const search = query.trim().toLocaleLowerCase("es");
  const destinationEntry = destination === null ? undefined : placed[destination];
  const selectedEntry = selected === null ? undefined : placed[selected];
  const options = [...variants.values()].filter(entry =>
    (!chosen.has(entry.card.number) || (destinationEntry?.card.number === entry.card.number && variant(destinationEntry) !== variant(entry)))
      && entry.card.name.toLocaleLowerCase("es").includes(search)
  );
  const pageCount = Math.max(1, Math.ceil(options.length / CARDS_PER_PAGE));
  const currentPage = Math.min(page, pageCount - 1);
  const canChange = total > filled || (selectedEntry && [...variants.values()].some(
    entry => entry.card.number === selectedEntry.card.number && variant(entry) !== variant(selectedEntry)
  ));

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    if (!selectingCard && restoreSlot.current !== null) {
      dialog.current?.querySelector<HTMLButtonElement>(`[data-workshop-slot="${restoreSlot.current}"]`)?.focus();
      restoreSlot.current = null;
    } else if (selectingCard || confirmSeal || confirmClear) {
      title.current?.focus();
    }
  }, [selectingCard, confirmSeal, confirmClear]);

  function openPicker(index: number) {
    setDestination(index);
    setPage(0);
    setQuery("");
  }

  function closePanel() {
    if (busy) return;
    if (destination !== null) {
      restoreSlot.current = destination;
      setDestination(null);
    } else if (confirmClear) {
      setConfirmClear(false);
    } else if (confirmSeal) {
      setConfirmSeal(false);
    } else {
      onClose();
    }
  }

  function chooseCard(entry: Entry) {
    if (destination === null) return;
    setSlots(placed.map((value, index) => index === destination ? entry.id : value?.id ?? null));
    setSelected(null);
    closePanel();
  }

  function selectSlot(index: number) {
    if (moving && selected !== null) {
      const next = placed.map(value => value?.id ?? null);
      [next[index], next[selected]] = [next[selected], next[index]];
      setSlots(next);
      setMoving(false);
      setSelected(index);
    } else if (placed[index]) {
      setSelected(selected === index ? null : index);
    } else {
      setSelected(null);
      openPicker(index);
    }
  }

  return <dialog ref={dialog} className="journey-dialog table-editor" aria-labelledby="table-editor-title"
    onCancel={event => { event.preventDefault(); closePanel(); }}>
    <div className="table-editor-screen" data-picker={selectingCard} data-confirm={confirmSeal || confirmClear}>
      <header className="table-editor-header">
        <h2 id="table-editor-title" tabIndex={-1} ref={title}>
          {selectingCard ? "Elige una carta" : confirmSeal ? "Guardar tabla" : confirmClear ? "Limpiar tabla" : "Arma tu tabla"}
        </h2>
        <button type="button" disabled={busy} onClick={closePanel}>
          {selectingCard || confirmSeal || confirmClear ? "Volver a la tabla" : "Cerrar"}
        </button>
      </header>
      {confirmSeal ? <>
        <p>Las 16 cartas quedarán reservadas en {name.trim()}. Podrás archivar y reactivar la tabla con su historial.</p>
        {error && <p role="alert" className="journey-error">{error}</p>}
        <button type="button" className="primary table-editor-save" disabled={busy || filled !== 16 || !name.trim()} onClick={save}>
          {busy ? "Guardando…" : "Sellar y guardar"}
        </button>
      </> : confirmClear ? <>
        <p>Quita las {filled} cartas del borrador. Puedes volver a elegirlas desde tus cartas disponibles.</p>
        <button type="button" className="table-editor-clear" onClick={() => {
          setSlots(slots.map(() => null));
          setSelected(null);
          setMoving(false);
          setConfirmClear(false);
        }}>Limpiar borrador</button>
      </> : selectingCard ? <>
        <input className="table-editor-input" aria-label="Buscar carta por nombre" placeholder="Buscar por nombre"
          value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} />
        <div className="table-editor-grid table-editor-pool">
          {options.slice(currentPage * CARDS_PER_PAGE, (currentPage + 1) * CARDS_PER_PAGE).map(entry =>
            <button key={entry.id} type="button" aria-label={[entry.card.name, variant(entry)].filter(Boolean).join(", ")} onClick={() => chooseCard(entry)}>
              <CardArt card={cardFor(entry.card.number)} />
              {variant(entry) && <span className="table-editor-variant">{variant(entry)}</span>}
            </button>
          )}
          {!options.length && <p>{search ? "No hay cartas con ese nombre." : "Ya usaste todas tus cartas disponibles."}</p>}
        </div>
        <nav aria-label="Páginas de cartas" className="table-editor-row">
          <button type="button" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}><ChevronLeft aria-hidden="true" /> Anterior</button>
          <span role="status">{currentPage + 1} de {pageCount}</span>
          <button type="button" disabled={currentPage + 1 === pageCount} onClick={() => setPage(currentPage + 1)}>Siguiente <ChevronRight aria-hidden="true" /></button>
        </nav>
      </> : <>
        <input className="table-editor-input" aria-label="Nombre de la tabla" placeholder="Nombre de la tabla"
          value={name} maxLength={50} disabled={busy} onChange={event => setName(event.target.value)} />
        <p className="table-editor-hint" role="status"><strong>{filled} de 16</strong> · {
          moving ? "Toca la casilla de destino."
          : selectedEntry ? [selectedEntry.card.name, variant(selectedEntry)].filter(Boolean).join(" · ")
          : "Toca una casilla para editarla."
        }</p>
        <div className="table-editor-grid table-editor-board">
          {placed.map((entry, index) => <button key={index} type="button" disabled={busy}
            data-workshop-slot={index} aria-pressed={selected === index}
            aria-label={`Casilla ${index + 1}, ${entry ? [entry.card.name, variant(entry)].filter(Boolean).join(", ") : "vacía"}`}
            onClick={() => selectSlot(index)}>
            {entry ? <><CardArt card={cardFor(entry.card.number)} />{variant(entry) && <span className="table-editor-foil" aria-hidden="true">✦</span>}</>
              : <span aria-hidden="true">+</span>}
          </button>)}
        </div>
        <div className="table-editor-row">
          {moving ? <button type="button" onClick={() => setMoving(false)}>Cancelar movimiento</button>
          : selected !== null ? <>
            <button type="button" disabled={busy || !canChange} onClick={() => openPicker(selected)}>Cambiar</button>
            <button type="button" disabled={busy} onClick={() => setMoving(true)}>Mover</button>
            <button type="button" disabled={busy} aria-label="Quitar carta" onClick={() => {
              setSlots(placed.map((entry, index) => index === selected ? null : entry?.id ?? null));
              setSelected(null);
            }}>Quitar</button>
          </> : <>
            <button type="button" disabled={busy || empty < 0 || total <= filled} onClick={() => openPicker(empty)} aria-label="Añadir carta"><Plus aria-hidden="true" /> Añadir</button>
            <button type="button" disabled={busy || total < 16} onClick={() => {
              setSlots(shuffledBoard([...distinct.values()]));
              setSelected(null);
              setMoving(false);
            }} aria-label="Generar al azar"><Shuffle aria-hidden="true" /> Al azar</button>
            <button type="button" className="table-editor-clear" disabled={busy || !filled}
              onClick={() => setConfirmClear(true)}><Trash2 aria-hidden="true" /> Limpiar</button>
          </>}
        </div>
        {total < 16 && <div className="table-editor-row"><span>Faltan {16 - total} cartas distintas.</span>
          <button type="button" disabled={busy} onClick={onPacks}>Ver sobrecitos</button>
        </div>}
        <button type="button" className="primary table-editor-save" disabled={busy || filled !== 16 || !name.trim()} onClick={() => setConfirmSeal(true)}>
          Guardar tabla
        </button>
      </>}
    </div>
  </dialog>;
}
