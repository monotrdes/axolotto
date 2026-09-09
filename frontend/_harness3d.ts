// Harness de iteración visual — F1 diorama continuo (untracked).
// Bundle: npx esbuild _harness3d.ts --bundle --outfile=../docs/prototipos/_world3d_bundle.js --format=iife
// Captura: node _shot.mjs _world3d_harness.html _f1_piramide.png 450 920
//          node _shot.mjs _world3d_harness.html _f1_tianguis.png 450 920 ?area=tianguis
//          node _shot.mjs _world3d_harness.html _f1_santuario.png 450 920 ?area=santuario
import { ThreeWorldEngine } from "./components/world3d/ThreeWorldEngine";
import { buildWorldScene3D } from "./components/world3d/WorldScene3D";

const area = (new URLSearchParams(location.search).get("area") ?? "piramide") as
  "piramide" | "tianguis" | "santuario";

const host = document.getElementById("host")!;
const engine = ThreeWorldEngine.create(host);

engine.onHotspot = (action) => console.log("hotspot:", action);

buildWorldScene3D({
  axolotitos: [
    { id: "axo1", isEgg: false, skinColor: "pink", name: "Axo 1" } as any,
    { id: "axo2", isEgg: false, skinColor: "gold", name: "Axo 2" } as any,
    { id: "axo3", isEgg: true, skinColor: "astral", name: "Huevo 1" } as any,
  ],
  podio: [],
  amigos: [],
  qualityTier: "media",
}).then((scene) => {
  engine.setScene(scene);
  engine.focusStall(`area:${area}`);

  // Reportar triángulos tras 1 frame
  engine.onAfterRender.add(() => {
    const tri = engine.renderer.info.render.triangles;
    const label = document.getElementById("tri-count");
    if (label) label.textContent = `triangles: ${tri}`;
  });
});
