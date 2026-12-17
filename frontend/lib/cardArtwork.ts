export function cardArtwork(number: number) {
  const id = String(number).padStart(2, "0");
  if (number === 11 || number === 33) return `/cartas-edicion6/${id}-corregida.webp`;
  return `/cartas-edicion6/${id}.webp${number === 1 ? "?v=nado" : ""}`;
}
