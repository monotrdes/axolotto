import { MapHorizon, MapScenery, mapNodeX } from "@/components/campaign/MapScenery";

import "@/components/campaign/campaign-v3.css";

const regions = ["El Manantial", "Los Canales", "Jardín Nocturno", "Templo Lunar"];
const nodeSize = 42;
const titles = [
  "La primera llamada", "El cuadrito", "Las cuatro esquinas", "Dos tablas, una línea",
  "El pocito", "La trajinera", "Entre flores", "El mercado flotante", "El puente de colores",
  "Marea creciente", "La última trajinera", "La cruz del canal", "La L del jardín",
  "Flores dormidas", "La X nocturna", "Las luciérnagas", "El sendero perdido", "El estanque mágico",
  "Mariposas de cristal", "La flor de medianoche", "Dos figuras", "La Z lunar",
  "El espejo de jade", "Las puertas antiguas", "Lotería completa", "El guardián de piedra",
  "Las escaleras infinitas", "El reflejo de la luna", "La noche eterna", "El gran Gritón",
];

export default function MapPreview() {
  return (
    <main className="map-preview" style={{ minHeight: "100dvh", background: "#191419", color: "#fff7f3", padding: "24px 12px" }}>
      <article style={{ maxWidth: 460, margin: "auto" }}>
        <h1 style={{ fontSize: 28 }}>Axolotto · Mapa de campaña</h1>
        <p>Vista del recorrido de 30 niveles. Empieza en El Manantial y sube hacia el Templo Lunar.</p>
        <a href="#manantial" style={{ color: "#ffabd1" }}>Ir al inicio del recorrido ↓</a>
        <MapHorizon />
        {[3, 2, 1, 0].map(region => {
          const count = region ? 9 : 3;
          const end = 3 + 9 * region;
          return (
            <section key={region} id={region === 0 ? "manantial" : undefined}
              aria-label={regions[region]} style={{ position: "relative", height: count * 140 + 120, contain: "layout paint" }}>
              <div style={{ position: "absolute", inset: 0 }}>
                <MapScenery region={region} count={count} restored={region === 0} />
              </div>
              <h2 style={{ position: "absolute", top: 12, left: 12, background: "#191419", borderRadius: 12, padding: "8px 12px" }}>
                {regions[region]}
              </h2>
              {Array.from({ length: count }, (_, index) => (
                <span key={index} style={{
                  position: "absolute", top: 123 + index * 140, left: mapNodeX(index) + "%",
                  width: nodeSize, height: nodeSize, transform: "translate(-50%, -50%)",
                  display: "grid", placeItems: "center", borderRadius: "50%", color: "#fff",
                  background: index === 0 ? "#191419" : "#b90050", border: "3px solid #fff7f3", fontWeight: 800,
                }}>{end - index}<strong className="preview-level-title" style={{
                    position: "absolute", top: "calc(100% + 8px)", left: "50%", transform: "translateX(-50%)",
                    padding: "4px 8px", width: "max-content", maxWidth: 150, borderRadius: 8,
                    background: "#211922", color: "#fff7ee", textAlign: "center", fontSize: 12,
                  }}>{titles[end - index - 1]}</strong></span>
              ))}
            </section>
          );
        })}
      </article>
    </main>
  );
}

