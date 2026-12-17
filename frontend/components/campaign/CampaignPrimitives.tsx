"use client";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { type Board, type Card, PATTERNS } from "./types";
import PrintedCard from "../festival/PrintedCard";
import { cardArtwork as campaignCardImage } from "../../lib/cardArtwork";
export { campaignCardImage };
export function Dialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = ref.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="journey-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        <button aria-label="Cerrar ventana" onClick={onClose}>
          ✕
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function CardArt({ card }: { card?: Card }) {
  return <PrintedCard number={card?.number} name={card?.name ?? "Carta"} image={card ? campaignCardImage(card.number) : undefined} />;
}
export const BOARD_MARKERS = [
  { id: "bean", name: "Frijol", wins: 0 },
  { id: "cap", name: "Corcholata rosa", wins: 0 },
  { id: "spring", name: "Gota del Manantial", wins: 1 },
  { id: "canal", name: "Corcholata de jade", wins: 3 },
  { id: "lunar", name: "Corcholata lunar", wins: 12 },
  { id: "garden", name: "Luciérnaga del Jardín", wins: 21 },
  { id: "temple", name: "Medallón del Templo", wins: 30 },
] as const;

export type BoardMarker = (typeof BOARD_MARKERS)[number]["id"];

export function MarkerToken({ marker, position }: { marker: BoardMarker; position?: { x: number; y: number } }) {
  const style = position ? { "--marker-x": `${position.x}%`, "--marker-y": `${position.y}%` } as CSSProperties : undefined;
  return <span className={`board-marker board-marker-${marker}`} style={style} aria-hidden="true">
    {marker === "bean" ? (
      <svg viewBox="0 0 40 32" focusable="false">
        <path d="M6 23C1 17 5 7 14 4c9-3 19-1 22 5 3 5-3 7-7 8-5 2-3 7-8 10-5 4-12 2-15-4Z" fill="#a85132" stroke="#482319" strokeWidth="2.4" />
        <path d="M9 14c3-6 10-8 15-7M26 14c-5 1-8 4-8 8" fill="none" stroke="#edab80" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ) : marker === "spring" || marker === "garden" || marker === "temple" ? (
      <svg viewBox="0 0 40 40" focusable="false">
        {marker === "spring" ? <>
          <path d="M20 3C15 12 7 18 7 25a13 13 0 0 0 26 0c0-7-8-13-13-22Z" fill="#5bcac3" stroke="#164f51" strokeWidth="2.4" />
          <path d="M13 25c0-4 3-7 5-9" fill="none" stroke="#dcfff5" strokeWidth="2.6" strokeLinecap="round" />
        </> : marker === "garden" ? <>
          <path d="M20 23C8 25 4 17 8 12c4-5 10 0 12 5 2-5 8-10 12-5 4 5 0 13-12 11Z" fill="#9e81e1" stroke="#523477" strokeWidth="2" />
          <ellipse cx="20" cy="25" rx="7" ry="10" fill="#ffdf67" stroke="#56346b" strokeWidth="2" />
          <path d="M20 19v12" stroke="#fff5b4" strokeWidth="2.5" strokeLinecap="round" />
        </> : <>
          <circle cx="20" cy="20" r="16" fill="#f4bb4d" stroke="#733a22" strokeWidth="2.5" />
          <circle cx="20" cy="20" r="12" fill="#ffda7c" stroke="#ad642c" strokeWidth="1.4" />
          <path d="M20 9l3 7 8 4-8 3-3 8-3-8-8-3 8-4z" fill="#fff8cb" stroke="#aa5827" strokeWidth="1.5" />
        </>}
      </svg>
    ) : <img src="/campaign-v3/fichas/corcholata.webp" alt="" draggable={false} />}
  </span>;
}

export function BoardGrid({
  board,
  cards,
  called = [],
  current,
  onMark,
  disabled = false,
  highlight = false,
  targetCells = [],
  specialCards = [],
  marker = "cap",
}: {
  board: Board;
  cards: Card[];
  called?: number[];
  current?: number | null;
  onMark?: (cell: number) => void;
  disabled?: boolean;
  highlight?: boolean;
  targetCells?: number[];
  specialCards?: number[];
  marker?: BoardMarker;
}) {
  const [positions, setPositions] = useState<Record<number, { x: number; y: number }>>({});
  return (
    <div className="journey-board-grid" role="group" aria-label={board.name}>
      {board.card_ids.map((id, cell) => {
        const marked = board.marked_indices?.includes(cell) ?? false;
        const card = cards.find((item) => item.id === id);
        const special = specialCards.includes(id);
        return onMark ? (
          <button
            key={cell}
            className={`${marked ? "marked" : ""} ${highlight && id === current ? "called" : ""} ${targetCells.includes(cell) ? "target" : ""} ${special ? "match-special-card" : ""}`}
            aria-label={`${card?.name ?? `Carta ${id}`}, fila ${Math.floor(cell / 4) + 1}, columna ${(cell % 4) + 1}${special ? ", holográfica fusionada" : ""}${marked ? ", marcada" : ""}${called.includes(id) ? ", cantada" : ""}`}
            aria-pressed={marked}
            disabled={disabled || marked}
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              const point = event.detail && bounds.width && bounds.height
                ? { x: 100 * (event.clientX - bounds.left) / bounds.width, y: 100 * (event.clientY - bounds.top) / bounds.height }
                : { x: 50, y: 50 };
              setPositions(previous => ({ ...previous, [cell]: point }));
              onMark(cell);
            }}
          >
            <CardArt card={card} />
            {marked && <MarkerToken marker={marker} position={positions[cell]} />}
          </button>
        ) : (
          <div
            key={cell}
            className={`${marked ? "marked" : ""} ${targetCells.includes(cell) ? "target" : ""} ${special ? "match-special-card" : ""}`}
          >
            <CardArt card={card} />
            {marked && <MarkerToken marker={marker} />}
          </div>
        );
      })}
    </div>
  );
}
const ROWS = Array.from({ length: 4 }, (_, row) =>
  [0, 1, 2, 3].map((col) => row * 4 + col),
);
const COLS = Array.from({ length: 4 }, (_, col) =>
  [0, 1, 2, 3].map((row) => row * 4 + col),
);
export const PATTERN_ROUTES: Record<string, number[][]> = {
  line: [...ROWS, ...COLS, [0, 5, 10, 15], [3, 6, 9, 12]],
  cuadrito: [0, 1, 2, 4, 5, 6, 8, 9, 10].map((i) => [i, i + 1, i + 4, i + 5]),
  esquinas: [[0, 3, 12, 15]],
  pocito: [[5, 6, 9, 10]],
  cruz: ROWS.flatMap((row) => COLS.map((col) => [...new Set([...row, ...col])])),
  l_shape: [
    [0, 1, 2, 3, 4, 8, 12],
    [0, 1, 2, 3, 7, 11, 15],
    [0, 4, 8, 12, 13, 14, 15],
    [3, 7, 11, 12, 13, 14, 15],
  ],
  z_shape: [
    [0, 1, 2, 3, 6, 9, 12, 13, 14, 15],
    [0, 1, 2, 3, 5, 10, 12, 13, 14, 15],
  ],
  cruz_diagonal: [[0, 3, 5, 6, 9, 10, 12, 15]],
  full_board: [Array.from({ length: 16 }, (_, i) => i)],
};
export function Pattern({ name }: { name: string }) {
  return <PatternCycle key={name} name={name} />;
}
function PatternCycle({ name }: { name: string }) {
  const routes = PATTERN_ROUTES[name] ?? PATTERN_ROUTES.full_board;
  const [routeIndex, setRouteIndex] = useState(0);
  useEffect(() => {
    if (routes.length <= 1 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(
      () => setRouteIndex((current) => (current + 1) % routes.length),
      1100,
    );
    return () => window.clearInterval(timer);
  }, [routes]);
  const active = routes[routeIndex] ?? routes[0];
  return (
    <figure className={`journey-pattern ${routes.length > 1 ? "route-cycle" : ""}`}>
      <div aria-hidden="true" key={`${name}-${routeIndex}`}>
        {Array.from({ length: 16 }, (_, i) => (
          <i className={active.includes(i) ? "on" : ""} key={i} />
        ))}
      </div>
      <figcaption>{PATTERNS[name] ?? name}</figcaption>
      {routes.length > 1 && <small aria-hidden="true">Forma {routeIndex + 1}/{routes.length}</small>}
    </figure>
  );
}
export function remainingForPattern(marked: number[], pattern: string) {
  const options = PATTERN_ROUTES[pattern] ?? PATTERN_ROUTES.full_board;
  return Math.min(
    ...options.map(
      (cells) => cells.filter((cell) => !marked.includes(cell)).length,
    ),
  );
}
