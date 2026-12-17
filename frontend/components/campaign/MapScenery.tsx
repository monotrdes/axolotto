export function mapNodeX(index: number) {
  return [50, 68, 53, 33, 43, 66, 57, 34, 50][index % 9];
}

const palette = [
  { base: "#acd8ca", water: "#64b8aa", leaf: "#377d64", bloom: "#ef75a5", pool: "#4aa6a4", landmark: "#8cba7e" },
  { base: "#8cd2c0", water: "#419d9d", leaf: "#396e51", bloom: "#ea716c", pool: "#2e8793", landmark: "#7da374" },
  { base: "#39325c", water: "#514575", leaf: "#6f609c", bloom: "#f495ce", pool: "#474873", landmark: "#70608c" },
  { base: "#273955", water: "#415e7e", leaf: "#9faec8", bloom: "#f6cf86", pool: "#345875", landmark: "#657994" },
];

const seams = [
  { land: "#6abaae", water: "#4caca4" },
  { land: "#6d7895", water: "#507f9b" },
  { land: "#343958", water: "#48516f" },
];

function blendStops(region: number, channel: "land" | "water") {
  const colors = palette[region];
  const middle = channel === "land" ? colors.base : colors.water;
  return [
    seams[region]?.[channel] ?? middle,
    middle,
    middle,
    seams[region - 1]?.[channel] ?? middle,
  ];
}

const scenes = [
  [["boat", "reeds", "flowers"], ["falls", "dragonfly", "lily"], ["lily", "fish", "reeds"]],
  [
    ["bridge", "lantern", "flowers"], ["boat", "flowers", "bridge"], ["stall", "lantern", "tiles"],
    ["bridge", "fish", "stall"], ["stall", "boat", "flowers"], ["flowers", "dragonfly", "boat"],
    ["boat", "tiles", "reeds"], ["lily", "bridge", "flowers"], ["boat", "reeds", "fish"],
  ],
  [
    ["greenhouse", "tiles", "lantern"], ["mushroom", "moon", "jade"], ["butterfly", "flowers", "greenhouse"],
    ["lily", "fish", "lantern"], ["bridge", "butterfly", "mushroom"], ["lantern", "dragonfly", "lily"],
    ["mushroom", "flowers", "butterfly"], ["flowers", "lantern", "reeds"], ["lantern", "boat", "mushroom"],
  ],
  [
    ["altar", "moon", "glyph"], ["moon", "jade", "lantern"], ["jade", "tiles", "altar"],
    ["tiles", "glyph", "lantern"], ["glyph", "jade", "tiles"], ["moon", "lantern", "bridge"],
    ["altar", "glyph", "tiles"], ["jade", "fish", "glyph"], ["glyph", "greenhouse", "lantern"],
  ],
];
const aquaticSprites = new Set(["fish", "lily", "reeds", "boat", "falls", "bridge"]);
const flyingSprites = new Set(["butterfly", "dragonfly"]);

function spriteFile(sprite: string) {
  return `/campaign-v3/map-sprites/${sprite}.webp`;
}

function MapLandscape({ region, index, x, y, clip, restored }: {
  region: number; index: number; x: number; y: number; clip: string; restored: boolean;
}) {
  const sprites = scenes[region][index];
  const left = x >= 200;
  const bank = left ? 69 : 331;
  const water = left ? 348 : 52;
  const landSprites = sprites.filter(sprite => !aquaticSprites.has(sprite) && !flyingSprites.has(sprite) && sprite !== "moon");
  const hasWater = sprites.some(sprite => aquaticSprites.has(sprite));
  const hasPlatform = landSprites.length > 0;
  const color = palette[region];
  return (
    <g>
      {hasPlatform && <>
        <path d={`M${bank} ${y + 26} Q${bank} ${y + 57}, ${x} ${y + 58}`}
          fill="none" stroke="#ccaa91" strokeOpacity=".64" strokeWidth="8" strokeLinecap="round" />
        <ellipse cx={bank} cy={y + 22} rx="64" ry="30" fill={color.leaf} opacity=".9" />
        <ellipse cx={bank} cy={y + 16} rx="61" ry="27" fill={color.landmark} />
        <path d={`M${bank - 45} ${y + 20} q20 14 43 13`} fill="none" stroke="#fff4db" strokeWidth="2" opacity=".46" />
      </>}
      {hasWater && <>
        <path d={`M${water} ${y + 48} Q${water} ${y + 61}, ${x} ${y + 63}`}
          fill="none" stroke={color.water} strokeWidth="28" strokeLinecap="round" />
        <ellipse cx={water} cy={y + 37} rx="77" ry="43" fill={color.water} />
        <ellipse cx={water} cy={y + 37} rx="69" ry="35" fill={color.pool} />
      </>}
      <g clipPath={`url(#${clip})`}>
        {sprites.includes("fish") && <g transform={`translate(${water},${y + 37})`}>
          <g className="map-fish"><image href={spriteFile("fish")} x="-22" y="-25" width="44" height="38" opacity=".72" /></g>
        </g>}
        {hasWater && <g className="map-water-glints" fill="none" stroke="#e4f8f4" strokeWidth="1.7" strokeLinecap="round" opacity=".54">
          <path d={`M${water - 43} ${y + 33}q9-4 18 0m9 24q7-4 13 0m10-31q9-4 17 0`} />
        </g>}
      </g>
      {sprites.map((sprite, slot) => {
        if (sprite === "fish") return null;
        const flying = flyingSprites.has(sprite);
        const aquatic = aquaticSprites.has(sprite);
        const moon = sprite === "moon";
        const root = aquatic ? water : bank;
        const offset = slot === 0 ? 0 : slot === 1 ? -23 : 25;
        const size = slot === 0 ? 93 : 57;
        const imageX = root + offset - size / 2;
        const imageY = y + (aquatic ? 26 : moon ? -40 : flying ? -48 : 11) - size * .66;
        return <g key={sprite} className={flying ? "map-winged" : sprite === "boat" ? "map-boat" : undefined}>
          <image href={spriteFile(sprite)} x={imageX} y={imageY} width={size} height={size * .86} />
        </g>;
      })}
      {(hasPlatform || !hasWater) && [0, 1].map(particle => <circle key={particle} className="map-particle"
        cx={bank + 27 + particle * 13} cy={y - 5 - particle * 10}
        r={restored ? 2.8 : 1.8} fill={color.bloom}
        style={{ animationDelay: `-${(index + particle * 1.4) % 4}s` }} />)}
    </g>
  );
}

export function MapScenery({ region, count, restored }: { region: number; count: number; restored: boolean }) {
  const colors = palette[region];
  const height = count * 140 + 120;
  const nodes = Array.from({ length: count }, (_, index) => ({ x: mapNodeX(index) * 4, y: 123 + index * 140 }));
  const prefix = `map-${region}`;
  const path = nodes.reduce((d, node, index) => {
    const previous = index ? nodes[index - 1] : { x: 200, y: 0 };
    const middle = (previous.y + node.y) / 2;
    return `${d} C ${previous.x} ${middle}, ${node.x} ${middle}, ${node.x} ${node.y}`;
  }, "M 200 0") + ` C ${nodes.at(-1)?.x} ${height - 70}, 200 ${height - 50}, 200 ${height}`;
  return (
    <svg className="map-scenery" viewBox={`0 0 400 ${height}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        {(["land", "water"] as const).map(channel => (
          <linearGradient id={`${prefix}-${channel}`} key={channel} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={height}>
            {blendStops(region, channel).map((color, index) => <stop key={index} offset={[0, .27, .73, 1][index]} stopColor={color} />)}
          </linearGradient>
        ))}
        {nodes.map(({ x, y }, index) => <clipPath id={`${prefix}-pool-${index}`} key={index}>
          <ellipse cx={x >= 200 ? 348 : 52} cy={y + 37} rx="67" ry="33" />
        </clipPath>)}
      </defs>
      <rect width="400" height={height} fill={`url(#${prefix}-land)`} />
      <path d={path} stroke={`url(#${prefix}-water)`} strokeWidth="107" fill="none" />
      {nodes.map(({ x, y }, index) => <MapLandscape key={y} region={region} index={index}
        x={x} y={y} clip={`${prefix}-pool-${index}`} restored={restored} />)}
      <path d={path} stroke="#303350" strokeOpacity=".24" strokeWidth="39" fill="none" />
      <path d={path} stroke="#e8b89b" strokeWidth="31" fill="none" />
      <path className="map-route" d={path} stroke="#fff7e6" strokeWidth="3" strokeDasharray="2 13" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function MapHorizon() {
  return (
    <section className="map-horizon" aria-label="Próximamente en Axolotto">
      <svg viewBox="0 0 400 220" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="horizon-sky" x2="0" y2="1"><stop stopColor="#191427" /><stop offset="1" stopColor="#273955" /></linearGradient>
        </defs>
        <rect width="400" height="220" fill="url(#horizon-sky)" />
        <path d="M200 220v-70" stroke="#e8b89b" strokeWidth="31" />
        <path d="M200 220v-70" stroke="#fff7e6" strokeWidth="3" strokeDasharray="2 13" strokeLinecap="round" />
        <path d="M119 183v-25h16v-27h16v-25h16V80h66v26h16v25h16v27h16v25Z" fill="#584470" stroke="#9c7aac" strokeWidth="3" />
        <path d="M181 173v-57a19 19 0 0 1 38 0v57Z" fill="#f7a1ce" />
        <path d="M190 173v-55a10 10 0 0 1 20 0v55Z" fill="#fff0cb" />
        <path d="M0 168q50-33 111 0t75 4l-18 24H0Zm400 0q-50-33-111 0t-75 4l18 24h168Z" fill="#8a78ad" opacity=".85" />
        <path d="m81 91 4 9 9 4-9 4-4 9-4-9-9-4 9-4Zm239-15 4 9 9 4-9 4-4 9-4-9-9-4 9-4Z" fill="#f6cf86" />
      </svg>
      <div><strong>Próximamente</strong><span>¿Qué hay detrás de la luna?</span></div>
    </section>
  );
}
