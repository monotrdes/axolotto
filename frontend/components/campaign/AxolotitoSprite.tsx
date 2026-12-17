export const SPRITE_OPTIONS = {
  palette: ["Rosa", "Dorado", "Gris perla", "Jade", "Lavanda", "Agua", "Mandarina", "Bugambilia"],
  gills: ["Pluma", "Helecho", "Pétalo", "Abanico", "Ola", "Coral"],
  eyes: ["Redondos", "Risueños", "Soñolientos", "Curiosos", "Serenos", "Estrella"],
  tail: ["Lunar", "Espiral", "Hoja", "Aleta", "Cometa"],
  markings: ["Liso", "Pecas", "Lunares", "Rayas", "Estrellitas", "Ondas"],
  accessory: ["Ninguno", "Flor", "Pañuelo", "Diadema", "Collar", "Broche"],
} as const;

export type SpriteRecipe = Record<keyof typeof SPRITE_OPTIONS, number>;

export function makeSpriteRecipe(seed: string, legacyAppearance?: string): SpriteRecipe {
  const index = (layer: keyof SpriteRecipe) => {
    let hash = 2166136261;
    for (const character of `${layer}:${seed}`) {
      hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
    }
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 0x45d9f3b);
    hash ^= hash >>> 16;
    return (hash >>> 0) % SPRITE_OPTIONS[layer].length;
  };
  const legacyColors = new Map([["pink", 0], ["gold", 1], ["gray_light", 2]]);
  const legacyColor = legacyColors.get(legacyAppearance ?? "");
  return {
    palette: legacyColor ?? index("palette"),
    gills: index("gills"),
    eyes: index("eyes"),
    tail: index("tail"),
    markings: index("markings"),
    accessory: index("accessory"),
  };
}

const palettes = [
  ["#f8aca8", "#ffe0c9", "#c85068", "#693451"],
  ["#edb554", "#fff0b6", "#d97552", "#603b31"],
  ["#aca7c8", "#f5e9ed", "#a45d8d", "#423a62"],
  ["#84bd88", "#e1edbb", "#4e9378", "#214e44"],
  ["#bba0da", "#f4deef", "#9463b5", "#513658"],
  ["#80c8c7", "#d7efe4", "#348c9f", "#274859"],
  ["#f4a47a", "#ffe5ac", "#ce694e", "#6e3a38"],
  ["#e689ad", "#facfce", "#aa4276", "#602c4e"],
] as const;

const tails = [
  ["M118 136C168 153 191 117 170 92C191 96 197 122 188 141C178 163 143 170 115 151Z", "M135 151Q171 155 184 122"],
  ["M113 134C153 155 189 146 186 121C183 108 165 106 162 120Q160 132 173 131C150 143 141 112 162 102C199 87 210 139 180 156Q150 170 113 151Z", "M128 148Q169 165 187 143"],
  ["M115 135C145 149 172 132 190 102C195 132 168 169 114 152Z", "M133 150Q166 145 182 123"],
  ["M115 134Q157 148 177 117L181 98Q197 102 192 119Q203 123 194 139L189 146Q164 166 115 151Z", "M130 149Q172 154 187 126"],
  ["M114 134Q157 151 176 113L172 97L195 105L199 126L184 123Q179 167 115 151Z", "M131 148Q171 156 186 123"],
] as const;

const gillShapes = [
  "M66 70Q44 61 25 38Q26 62 56 80Q34 78 17 65Q24 87 55 89Q35 93 22 88Q32 104 61 99Z",
  "M65 73Q47 61 30 33Q24 42 36 59L22 52Q27 69 46 75L18 74Q28 88 51 87L27 98Q44 107 64 94Z",
  "M65 72C47 70 28 28 24 43C18 55 40 74 46 77C32 65 17 61 17 73C18 86 41 94 54 88C31 91 22 98 32 104Q49 109 65 93Z",
  "M65 72L35 36Q23 42 23 51L41 73L15 65Q11 76 17 85L42 87L24 94Q30 109 44 104L65 94Z",
  "M66 75Q43 70 42 58Q39 32 19 39Q31 43 29 57Q28 73 50 80Q36 72 16 77Q28 93 48 90Q35 98 22 95Q38 110 63 96Z",
  "M65 75L49 57L47 41L40 36L36 47L40 57L31 55L23 43L18 48L23 65L42 76L25 73L16 78L23 87L43 89L24 96L26 105L47 103L64 94Z",
] as const;

function Eye({ x, variant, ink }: { x: number; variant: number; ink: string }) {
  if (variant === 1 || variant === 2 || variant === 4) {
    const shape = variant === 1 ? "M-7 2Q0-10 7 2" : variant === 2 ? "M-7-1Q0 5 7-1" : "M-6-3Q0 7 6-3";
    return <path d={shape} transform={`translate(${x} 78)`} stroke={ink} strokeWidth="3.5" fill="none" />;
  }
  return (
    <g transform={`translate(${x} 78)`}>
      <ellipse rx={variant === 3 ? 11 : 9} ry={variant === 3 ? 13 : 11} fill="#fff7e9" stroke={ink} strokeWidth="2.6" />
      <ellipse cx="2" rx={variant === 3 ? 7 : 6} ry={variant === 3 ? 10 : 8} fill={ink} stroke="none" />
      {variant === 5 ? (
        <path d="M0-6 1-2 5-1 1 0 0 4-1 0-5-1-1-2Z" fill="#fff9df" />
      ) : <circle cx="-2" cy="-3" r="2.3" fill="#fff9df" />}
    </g>
  );
}

function Markings({ variant, color }: { variant: number; color: string }) {
  const spots = [[79, 94], [86, 99], [92, 94], [128, 94], [134, 99], [141, 94], [104, 130], [113, 133], [109, 140]];
  if (variant === 1 || variant === 2) {
    return <g fill={color} stroke="none" opacity={variant === 1 ? 0.78 : 0.34}>
      {spots.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={variant === 1 ? 1.8 : i % 2 ? 3 : 4.5} />)}
    </g>;
  }
  if (variant === 3 || variant === 5) {
    const waving = variant === 5;
    return <g fill="none" stroke={color} opacity=".6" strokeWidth="2">
      {[0, 1, 2].map(i => <path key={i} transform={`translate(0 ${i * 6})`} d={waving ? "M99 123Q104 118 109 123T119 123" : "M100 124q10 5 18 0"} />)}
    </g>;
  }
  if (variant === 4) {
    return <g fill={color} stroke="none" opacity=".66">
      {[[79, 94], [138, 94], [101, 127], [117, 134]].map(([x, y]) => (
        <path key={x} transform={`translate(${x} ${y})`} d="M0-4 1-1 4 0 1 1 0 4-1 1-4 0-1-1Z" />
      ))}
    </g>;
  }
  return null;
}

function Accessory({ variant }: { variant: number }) {
  switch (variant) {
    case 1:
      return <g transform="translate(147 53)" strokeWidth="1.4">
        <path d="M0-4C-7-13-13-6-6 0C-15 4-7 12 0 5Q8 13 10 4L5 0Q13-9 5-10Z" fill="#ffd978" />
        <circle r="3.5" fill="#ce685a" />
      </g>;
    case 2:
      return <g fill="#3d918c" strokeWidth="1.8">
        <path d="M79 106Q110 116 137 105L131 122Q100 125 82 116Z" />
        <path d="M130 115l16 5-12 6-8-5" />
      </g>;
    case 3:
      return <path d="M77 51Q111 34 144 52L141 60Q111 44 81 59Z" fill="#e6b345" strokeWidth="1.6" />;
    case 4:
      return <g strokeWidth="1.7">
        <path d="M86 109q24 23 48-1" fill="none" />
        <path d="M110 115l6 6-6 7-6-7Z" fill="#e5ae58" />
      </g>;
    case 5:
      return <g transform="translate(124 123)" strokeWidth="1">
        <circle r="6.4" fill="#f6db76" />
        <path d="m0-3 1 2 3 1-3 1-1 3-1-3-3-1 3-1Z" fill="#bf6658" />
      </g>;
    default:
      return null;
  }
}

export default function AxolotitoSprite({ recipe, className, label, animate = true, celebrate = false, mood = "idle", hatchling = false }: {
  recipe: SpriteRecipe;
  className?: string;
  label?: string;
  animate?: boolean;
  celebrate?: boolean;
  mood?: "idle" | "focused" | "surprised" | "winning" | "sad";
  hatchling?: boolean;
}) {
  const [skin, belly, accent, ink] = palettes[recipe.palette] ?? palettes[0];
  const [tail, fin] = tails[recipe.tail] ?? tails[0];
  const gill = gillShapes[recipe.gills] ?? gillShapes[0];
  return (
    <svg viewBox="8 24 204 150" className={[className, animate && "axo-animated", celebrate && "axo-celebrate", `axo-mood-${mood}`].filter(Boolean).join(" ")} role={label ? "img" : undefined}
      aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
      <ellipse cx="111" cy="166" rx="67" ry="8" fill="#233b30" opacity=".15" />
      <g className="axo-body-motion" stroke="#281c23" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
        <g className="axo-tail-motion">
          <path d={tail} fill={skin} />
          <path d={fin} fill="none" stroke={accent} strokeWidth="4" />
          <path d={fin} fill="none" stroke={belly} strokeWidth="1.1" opacity=".8" />
        </g>
        <path d="M87 140Q75 146 76 155L65 156L68 162L84 162Q95 160 100 149ZM126 139Q143 146 143 154L156 156L153 162L136 162Q128 161 120 151Z" fill={skin} />
        <path d="M82 110C70 124 78 154 110 156C140 157 147 131 135 111Q113 97 82 110Z" fill={skin} />
        <path d="M94 118C89 131 92 150 109 151C128 151 134 132 126 120Q111 111 94 118Z" fill={belly} stroke="none" />
        <path d="M97 139Q110 147 124 138" fill="none" stroke={accent} strokeWidth="1.6" opacity=".55" />
        <path d={!hatchling && (celebrate || mood === "winning" || mood === "surprised")
          ? "M84 120Q68 119 61 107L55 99Q50 92 45 98Q42 105 49 112Q57 134 84 136ZM133 119Q153 116 160 104L166 96Q171 90 176 96Q179 102 173 111Q163 135 136 136Z"
          : "M82 116Q68 120 64 129L58 129L59 134L67 138Q75 138 89 129M136 116Q149 113 149 105L154 102L158 105L157 115Q153 127 137 130"} fill={skin} />
        <g className="axo-gill-motion" fill={accent}>
          <path d={gill} />
          <path d={gill} transform="translate(220 0) scale(-1 1)" />
          <path d="M56 80Q39 70 30 60M57 88Q42 92 33 91M164 80Q181 70 190 60M163 88Q178 92 187 91" stroke={belly} opacity=".54" strokeWidth="1.8" fill="none" />
          <path d="M51 82l-8-1m10 12-7 3m123-14 8-1m-10 12 7 3" stroke={belly} opacity=".7" strokeWidth="1.45" fill="none" />
        </g>
        <path d="M56 78C61 51 83 40 110 40C139 40 161 54 164 78C168 105 144 114 110 114C76 114 52 103 56 78Z" fill={skin} />
        <path d="M69 95C71 110 96 112 110 112C128 112 148 107 152 97C133 99 130 89 110 90C90 89 86 99 69 95Z" fill={belly} opacity=".8" stroke="none" />
        <path d="M69 68Q78 53 96 51" fill="none" stroke={belly} opacity=".73" strokeWidth="2" />
        <path d="M68 86l6 2m65 0 6-2" fill="none" stroke={accent} opacity=".8" strokeWidth="3" />
        <g className="axo-eye-motion">
          <Eye x={86} variant={recipe.eyes} ink={ink} />
          <Eye x={134} variant={recipe.eyes} ink={ink} />
        </g>
        {mood === "surprised" ? <ellipse cx="110" cy="97" rx="5" ry="6" fill="#44212e" stroke="none" />
          : mood === "focused" || mood === "sad" ? <path d={mood === "focused" ? "M103 98Q110 96 118 97" : "M102 100Q110 92 118 99"} fill="none" strokeWidth="2.5" />
          : <>
            <path d="M99 92Q110 96 121 91Q118 106 109 105Q102 103 99 92Z" fill="#44212e" strokeWidth="2.4" />
            <path d="M105 102Q110 97 116 101Q111 106 105 102Z" fill="#ef8397" stroke="none" />
          </>}
        <Markings variant={recipe.markings} color={accent} />
        <Accessory variant={recipe.accessory} />
      </g>
    </svg>
  );
}
