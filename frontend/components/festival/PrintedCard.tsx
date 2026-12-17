import type { CSSProperties } from "react";

const palettes = [
  ["#df005d", "#ffdee9"], ["#bd4257", "#f9e4da"],
  ["#974371", "#f6dfec"], ["#176b61", "#e3f2e5"],
  ["#265c85", "#dfedf8"], ["#96561c", "#fff0cb"],
  ["#654294", "#ece4f7"],
];
const accents = [0,1,6,4,0,4,5,3,4,5,2,4,1,6,4,2,3,6,3,2,5,5,4,6,1,4,0,3,2,4,0,2,5,6,6,4,5,3,2,5,6,4,1,4,3,2,4,0,3,6,5,2,3,4];

export default function PrintedCard({ number, name, image, compact = false }: {
  number?: number;
  name: string;
  image?: string;
  compact?: boolean;
}) {
  const transparentArt = image?.startsWith("/cartas-edicion6/");
  const [rim, paper] = palettes[accents[(number ?? 0) - 1] ?? 0];
  return <span className={`printed-card${compact ? " printed-compact" : ""}`}
    style={{ "--printed-rim": rim, "--printed-paper": paper } as CSSProperties}>
    <span className="printed-number">{number ? String(number).padStart(2, "0") : "·"}</span>
    <span className="printed-picture">
      {/* Bundled local card art is served as-is in the static exports. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {image && <img src={image} alt="" width={500} height={745} draggable={false} style={transparentArt ? { mixBlendMode: "normal" } : undefined} />}
    </span>
    <span className="printed-name">{name}</span>
  </span>;
}
