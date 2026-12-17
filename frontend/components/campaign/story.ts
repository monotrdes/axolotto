import type { Level, Opponent } from "./types";

export type Guardian = Opponent & { emoji: string; shortName: string };
export type Episode = {
  id: string;
  guardian: Guardian;
  prelude: [string, string];
  victory: string;
  defeat: string;
  seal?: { name: string; icon: string };
};

export const GUARDIANS: Record<string, Guardian> = {
  nube: {
    id: "nube",
    shortName: "Nube",
    name: "Nube",
    species: "Coneja zacatuche pregonera",
    total_boards: 1,
    emoji: "🐇",
  },
  tacho: {
    id: "tacho",
    shortName: "Tacho",
    name: "Tacho",
    species: "Tlacuache cartonero",
    total_boards: 1,
    emoji: "🦡",
  },
  candelaria: {
    id: "candelaria",
    shortName: "Candelaria",
    name: "Candelaria",
    species: "Garza guardiana",
    total_boards: 2,
    emoji: "🪿",
  },
  chispa: {
    id: "chispa",
    shortName: "Chispa",
    name: "Chispa",
    species: "Xolo remero",
    total_boards: 2,
    emoji: "🐕",
  },
  lola: {
    id: "lola",
    shortName: "Lola",
    name: "Lola",
    species: "Rana cantora",
    total_boards: 3,
    emoji: "🐸",
  },
  copal: {
    id: "copal",
    shortName: "Copal",
    name: "Maestro Copal",
    species: "Tecolote enmascarado",
    total_boards: 5,
    emoji: "🦉",
  },
};

const RAW: Array<
  Omit<Episode, "id" | "guardian"> & { guardian: keyof typeof GUARDIANS }
> = [
  {
    guardian: "nube",
    prelude: [
      "El Festival Lunar ha quedado en silencio.",
      "Nube conserva la primera llamada. Demuéstrale que sabes escuchar el mazo.",
    ],
    victory: "La primera voz vuelve a cruzar el Manantial.",
    defeat: "Nube te recuerda: una tabla atenta vale más que muchas olvidadas.",
  },
  {
    guardian: "tacho",
    prelude: [
      "El marco del Gran Libro se deshizo bajo la lluvia.",
      "Tacho guarda las piezas entre sus recortes de cartón.",
    ],
    victory: "El marco vuelve a sostener una página del Gran Canto.",
    defeat: "Tacho sugiere mirar la figura antes de buscar cada carta.",
  },
  {
    guardian: "candelaria",
    prelude: [
      "El Sello del Agua duerme entre los juncos.",
      "Candelaria abrirá el paso si completas sus esquinas.",
    ],
    victory: "El Sello del Agua despierta y el Manantial vuelve a cantar.",
    defeat: "Candelaria señala las cuatro orillas: vigila las esquinas.",
    seal: { name: "Agua", icon: "💧" },
  },
  {
    guardian: "chispa",
    prelude: [
      "Los canales cambian de rumbo con cada canto.",
      "Chispa quiere verte navegar entre más de una tabla.",
    ],
    victory: "Tu equipo cruza el primer canal sin perder el compás.",
    defeat: "Chispa aconseja cambiar de tabla antes de que el canto se aleje.",
  },
  {
    guardian: "lola",
    prelude: [
      "Una melodía se esconde en el centro del canal.",
      "Lola conoce el pocito, pero sólo canta para quien lo encuentra.",
    ],
    victory: "La canción del pocito se une al Gran Libro.",
    defeat: "Lola tararea desde el centro: ahí comienza la figura.",
  },
  {
    guardian: "copal",
    prelude: [
      "El camino termina ante una máscara de amate.",
      "Maestro Copal combina todo lo aprendido para proteger el segundo sello.",
    ],
    victory: "El Sello del Camino ilumina nuevas rutas.",
    defeat:
      "Copal pide paciencia: cada fase conserva las marcas que ya reuniste.",
    seal: { name: "Camino", icon: "🛶" },
  },
  {
    guardian: "nube",
    prelude: [
      "Nube te espera bajo las flores nocturnas.",
      "Esta vez su llamada corre más rápido entre las hojas.",
    ],
    victory: "Nube inclina las orejas: ya escuchas como un auténtico gritón.",
    defeat: "Nube recomienda usar Respiro antes del siguiente canto.",
  },
  {
    guardian: "tacho",
    prelude: [
      "Tacho pinta señales con bugambilia y cempasúchil.",
      "Aprende a leer su amenaza sin perder de vista tu propia tabla.",
    ],
    victory:
      "Ahora puedes reconocer cuándo un rival está por cerrar su figura.",
    defeat: "Tacho dice: la ventaja orienta, pero tu figura decide.",
  },
  {
    guardian: "candelaria",
    prelude: [
      "Dos figuras custodian el jardín y una sola luna las alumbra.",
      "Candelaria espera que conserves la calma entre fases.",
    ],
    victory: "El Sello de la Noche cubre el Libro con tinta índigo.",
    defeat: "Candelaria recuerda que una fase terminada ya es terreno ganado.",
    seal: { name: "Noche", icon: "🌙" },
  },
  {
    guardian: "chispa",
    prelude: [
      "El eclipse dibuja un sendero en Z hacia el templo.",
      "Chispa rema deprisa; elige bien dónde mirar.",
    ],
    victory: "El sendero del eclipse queda trazado sobre papel de maíz.",
    defeat: "Chispa señala los extremos de la Z: recórrela antes de marcar.",
  },
  {
    guardian: "lola",
    prelude: [
      "Falta una página entera del Gran Libro.",
      "Lola conoce la canción completa y no dejará una casilla en silencio.",
    ],
    victory: "La tabla completa revela una puerta de obsidiana.",
    defeat: "Lola aconseja repartir la atención: toda casilla cuenta esta vez.",
  },
  {
    guardian: "copal",
    prelude: [
      "Tras la máscara aparece el Gran Gritón.",
      "Copal guardó el último sello para quien pudiera reunir todos los cantos.",
    ],
    victory:
      "Los cuatro sellos se unen. El Festival Lunar vuelve a cantar contigo.",
    defeat:
      "Copal te espera: cambia de equipo o vuelve con una ayuda de revancha.",
    seal: { name: "Gran Canto", icon: "☀" },
  },
];

export const EPISODES: Episode[] = RAW.map((item, index) => ({
  ...item,
  id: `chapter1-level${index + 1}`,
  guardian: GUARDIANS[item.guardian],
}));

const campaignGuardians = [
  ["nube", "Nube", "Ajolote pregonero", "🌿"],
  ["tacho", "Tacho", "Rana", "🐸"],
  ["candelaria", "Candelaria", "Tortuga de río", "🐢"],
  ["chispa", "Chispa", "Xolo remero", "🐕"],
  ["candela", "Candela", "Garza", "🪶"],
  ["marea", "Marea", "Nutria de río", "🪷"],
  ["farol", "Farol", "Tlacuache", "🏮"],
  ["eco", "Eco", "Murciélago", "🦇"],
  ["lola", "Lola", "Búho", "🦉"],
  ["copal", "Copal", "Jaguar", "🐆"],
  ["pluma", "Pluma", "Serpiente emplumada", "🪶"],
  ["eclipse", "Eclipse", "Conejo lunar", "🌙"],
];

export function episodeForLevel(
  level: Pick<Level, "id" | "opponent_id" | "episode_id" | "enemy_tables"> & Partial<Pick<Level, "number">>,
): Episode {
  const base =
    EPISODES[Math.max(0, Math.min(EPISODES.length - 1, level.id - 1))];
  const index = level.number && level.number >= 1 && level.number <= 30
    ? level.number <= 3 ? level.number - 1 : 3 + Math.floor((level.number - 4) / 3)
    : -1;
  const design = campaignGuardians[index];
  const guardian = design
    ? { id: design[0], name: design[1], shortName: design[1], species: design[2], emoji: design[3], total_boards: level.enemy_tables }
    : GUARDIANS[level.opponent_id ?? ""] ?? base.guardian;
  const additional = level.id > EPISODES.length;
  return {
    ...base,
    ...(additional ? {
      prelude: ["Hay una nueva parada en el camino.", `${guardian.name} te espera para cantar las cartas.`] as [string, string],
      victory: "¡Otro tramo del camino quedó abierto!",
      defeat: "Puedes volver a intentarlo cuando quieras.",
      seal: undefined,
    } : {}),
    id: level.episode_id ?? base.id,
    guardian: {
      ...guardian,
      total_boards: level.enemy_tables ?? guardian.total_boards,
    },
  };
}
