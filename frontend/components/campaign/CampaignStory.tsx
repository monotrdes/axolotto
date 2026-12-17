import type { Board, DuelBoard, Level, Opponent } from "./types";
import { episodeForLevel, GUARDIANS, type Episode } from "./story";

export function GuardianPortrait({
  opponent,
  mood = "friendly",
  size = "medium",
}: {
  opponent: Opponent;
  mood?: "friendly" | "focused" | "alarmed" | "leading" | "trailing" | "won" | "lost";
  size?: "small" | "medium" | "large";
}) {
  if (/^(nube|tacho|candelaria|chispa|candela|marea|farol|eco|lola|copal|pluma|eclipse)$/.test(opponent.id)) {
    return <span className={`guardian-sprite ${size} ${mood}`} aria-hidden="true">
      <img src={`/campaign-v3/guardians/${opponent.id}.webp`} alt="" />
    </span>;
  }
  const guardian = GUARDIANS[opponent.id] ?? GUARDIANS.nube;
  const source = `/campaign-v3/${guardian.id}-expressions.webp`;
  return (
    <div className={`guardian-portrait ${size}`} aria-hidden="true">
      <span className="guardian-fallback">{guardian.emoji}</span>
      {(["friendly", "focused", "alarmed"] as const).map((face) => (
        <span
          key={face}
          className={`guardian-art mood-${face} ${mood === face ? "active" : ""}`}
          style={{ backgroundImage: `url(${source})` }}
        />
      ))}
    </div>
  );
}

export function RivalMiniBoard({
  board,
  tactical,
}: {
  board?: Board;
  tactical?: DuelBoard;
}) {
  const marked = board?.marked_indices ?? [];
  return (
    <div className="rival-mini-board" aria-hidden="true">
      {Array.from({ length: 16 }, (_, cell) => (
        <i
          key={cell}
          className={`${marked.includes(cell) ? "marked" : ""} ${tactical?.target_cells.includes(cell) ? "target" : ""}`}
        />
      ))}
    </div>
  );
}

export function StoryCard({ episode, levelId }: { episode: Episode; levelId?: number }) {
  const { guardian } = episode;
  const challenge: Record<string, string> = {
    nube: "¡Marca lo que escuches y canta antes que yo!",
    tacho: "¿Ya tienes la figura? ¡Canta antes de que te gane!",
    candelaria: "¡Ojo! La figura va en una sola tabla.",
    chispa: "¡Remo rápido! No dejes pasar tu última carta.",
    lola: "¿Quién cantará primero bajo la luna?",
    copal: "¿Listo para llevarte mi sello? ¡Gáname!",
  };
  const scene: Record<number, string> = {
    6: "Empieza por el pocito y llena la tabla para cruzar el canal.",
    9: "Primero el cuadrito. ¡Termina con la tabla llena!",
    13: "¡Sube a mi trajinera! El primero en hacer un cuadrito lleva el remo.",
    14: "¿Ves las cuatro esquinas? Ahí escondí las flores.",
    15: "Primero una línea. ¡Después llena tu tabla en el mercado!",
    16: "¡Forma la cruz y cruza el puente antes que yo!",
    17: "¡Sube la marea! Primero el pocito, luego llena tu tabla.",
    18: "¡Última salida! Marca las esquinas y llena la tabla.",
    19: "Despierta las flores con un cuadrito y llena tu tabla.",
    20: "Sigue las luces de las esquinas hasta llenar la tabla.",
    21: "El sendero dobla en L. Desde ahí, llena la tabla.",
    22: "Forma una cruz y llena la tabla para abrir el estanque.",
    23: "Sigue las diagonales de las alas y termina con tabla llena.",
    24: "Traza una L y llena tu tabla antes de medianoche.",
    25: "Traza las diagonales del espejo y llena tu tabla.",
    26: "Traza la L y llena la tabla para abrir las puertas.",
    27: "Marca la cruz y llena la tabla para pasar.",
    28: "Tres figuras, tres escalones. ¡Nos vemos arriba!",
    29: "La luna dibuja una Z. ¡Termina con la tabla llena!",
    30: "¡Del pocito a la tabla llena para que vuelva la luz!",
  };
  return (
    <article className="duel-invite">
      <GuardianPortrait opponent={guardian} mood="focused" />
      <div>
        <strong>{guardian.name} · {guardian.total_boards} {guardian.total_boards === 1 ? "tabla" : "tablas"}</strong>
        <div>{scene[levelId ?? 0] ?? challenge[guardian.id] ?? "¡A ver quién canta primero!"}</div>
      </div>
    </article>
  );
}

export function JourneyBook({ levels }: { levels: Level[] }) {
  const guardians = new Map<string, { guardian: Opponent; met: boolean }>();
  for (const level of levels) {
    const { guardian } = episodeForLevel(level);
    guardians.set(guardian.id, {
      guardian,
      met: Boolean(guardians.get(guardian.id)?.met || level.completed),
    });
  }
  return (
    <div className="journey-book">
      <div className="journey-book-cover" aria-hidden="true">
        <span className="journey-book-cast" />
        <strong>El Gran Libro de los Cantos</strong>
      </div>
      <p>
        Las páginas se revelan al avanzar. Puedes volver a leerlas sin repetir
        las escenas.
      </p>
      <div className="journey-book-pages">
        {Array.from(guardians.values()).map(({ guardian, met: unlocked }) => {
          return (
            <article
              key={guardian.id}
              className={unlocked ? "unlocked" : "locked"}
            >
              {unlocked ? <GuardianPortrait opponent={guardian} size="small" /> : <span>✦</span>}
              <div>
                <h3>{unlocked ? guardian.name : "Página sellada"}</h3>
                <p>
                  {unlocked
                    ? guardian.species
                    : "Continúa la aventura para descubrirla."}
                </p>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

