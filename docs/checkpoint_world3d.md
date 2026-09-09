# CHECKPOINT — Mundo Diorama 3D de Papel (task-1781252081-99)

> **⚠️ FUENTE DE VERDAD DE PROGRESO** del rediseño visual 3D. Si eres una IA
> reanudando tras un /clear: este archivo + `git log` de `dev` son la verdad.
> Ignora memorias de sesión que lo contradigan.

## Protocolo de reanudación

1. Trabaja en `D:\Axolotto_2026\axolotto`, rama `dev`, commits directos a `dev`
   (conventional commits). NUNCA pushear a main/master.
2. Lee la decisión y el plan: `docs/plan_migracion_estilo_diorama_isometrico.md`
   (bloque "ACTUALIZACIÓN 2026-06-12" al inicio).
3. Referencias visuales canónicas: los 2 concept art del usuario (sesión
   2026-06-12) reflejados en `docs/prototipos/tianguis_demo_3d.html` (prototipo
   aprobado con VoBo) y capturas `tianguis_shot*.png` en esa carpeta.
4. Tras cada unidad de trabajo: actualizar este checkpoint (estado + bitácora)
   y commitearlo EN EL MISMO commit del avance. Entrada en `wiki/CHANGELOG.md`
   en cambios significativos.
5. Verificación: `npx tsc --noEmit` y `npx eslint <archivos>` en `frontend/`.
   NO arrancar servidores. Para iterar visualmente la **escena TS real**
   (untracked, recrear si faltan): `frontend/_harness3d.ts` +
   `docs/prototipos/_world3d_harness.html` —
   `npx esbuild _harness3d.ts --bundle --outfile=../docs/prototipos/_world3d_bundle.js --format=iife`
   y luego `node _shot.mjs _world3d_harness.html _world3d_shot.png 450 920`
   (Playwright; `_shot.mjs` también sirve para los prototipos HTML).
   OJO: el Read de imágenes reescala — comparar capturas con un HTML
   lado-a-lado a la misma escala, no a ojo entre lecturas.
6. Validación visual del usuario al cierre de cada fase.

## Decisiones tomadas (NO re-litigar)

- **Motor: three.js** — mundo 3D de papel extruido ("maqueta en caja").
  Cámara ortográfica dimétrica **34°** (frontal suficiente para ver tenderos
  bajo los toldos). NO R3F — three vanilla + módulo propio.
- **Axolotitos: billboards/puppets 2D siempre orientados a cámara**, y DEBEN
  poder **dar la espalda** (vista frontal Y trasera; evaluar ¾ si hace falta).
- Las 3 macrozonas existentes se conservan (Santuario/Tianguis/Pirámide);
  solo cambia el estilo visual. Migración zona por zona; Pixi sigue
  rendereando las zonas no migradas (swap de canvas bajo la cortina).
- Flags: `NEXT_PUBLIC_PAPER_WORLD=1` + `NEXT_PUBLIC_WORLD3D=1` (ambos ya en
  `frontend/.env.local`; son build-time → rebuild para ver cambios).
- La forja ahora es **El Reciclón** (cartas de lotería repetidas → tickets).
  El hotspot conserva el id `forja` (cableado de page.tsx intacto).
- Ids de hotspot del Tianguis 3D: `fountain`=Banco, `forja`=El Reciclón,
  `booster`=Venta de Sobrecitos, `adopcion`=Webitos Adopción, `p2p`=Trajineras.
- Quality tiers reusados de `world/engine/qualityTier.ts` (sombras off en
  "ligera", DPR cap 1.5/2).

## Arquitectura (dónde está cada cosa)

- `frontend/components/world3d/ThreeWorldEngine.ts` — renderer/cámara/luz/loop,
  raycast de hotspots (`userData.stallId`), `focusStall`/`resetFocus` con lerp,
  parallax puntero, pausa por visibilidad/UI.
- `frontend/components/world3d/paperPrimitives.ts` — paleta PAL + helpers:
  `paper()` (extrusión con canto), `terraceStack`, `picadoShape`, `sign`,
  `textPlane`, `plant`, `blobShape`...
- `frontend/components/world3d/TianguisScene3D.ts` — escena del Tianguis
  (port literal del prototipo). Expone `World3DScene` (group/hotspots/
  animations/stallFocus/playMelt/dispose) y anclas vacías **`attendant:<id>`**
  en cada puesto para los tenderos billboard.
- `frontend/components/world/GameCanvas.tsx` — integración: listener de
  `zoneSettled` del bridge → si macro === "tianguis" monta three y oculta el
  canvas Pixi (y viceversa). `focusStall`/`resetFocus`/`playMeltAnimation`
  ya rutean a 3D cuando `active3dRef` está activo.

## Estado actual

- **Rama**: `feature/mundo-continuo`. F0–F8 + F7 implementados. tsc + eslint limpios.
- F0: state machine (worldState reducer, Dock, HudTop, SheetHost, z-tokens).
- F1: diorama continuo (ThreeWorldEngine, WorldScene3D, GameCanvas sin cortina).
- F2: tienda diegética (WorldAnchor, ConfirmCard, WorldCard, storeService).
- F3: mochila diegética (cardTextures LRU, MochilaScene3D, useMochila).
- F4: pre-partida diegética (CenoteScene3D, multiplayerService, GameTable, useLobby).
- F5: mesa anclada al 3D (setTable, LoteriaBoard lg ≥44px, GameScreen).
- F6a: Santuario diegético (nidos, axos, decor, ajustes, luna, amigos).
- F6b: Pirámide diegética (VIP altar, Podio, Gashapons).
- F7: Pulido móvil + a11y + auto-degradación tier + limpieza + hotspotRouter split.
- F8: Revelados 3D (UnboxingScene3D, CapsuleReveal3D).
- ⏳ **PENDIENTES**: validación visual del usuario en la app real; capturas Playwright cuando haya harness actualizado; deploy a producción.

## PENDIENTES (en orden)

### P1 — "Manita de gato" al Tianguis 3D — ✅ HECHO
- [x] Grano de papel: `configurePaperStyle({grain})` + CanvasTexture 128px
      compartida en `paperMat` (GameCanvas lo apaga en tier "ligera").
- [x] Gradiente de atardecer (CanvasTexture en scene.background del motor:
      morado abajo → rosado cálido arriba) y cordillera trasera teal→durazno→
      arena→crema con capas más altas (paletas de longitud exacta — ojo: el
      wrap de `pal[i % len]` pone el color 0 en la cumbre si n > len).
- [x] Agua: ondas concéntricas expandiéndose (RingGeometry) en barcas y
      orillas + espuma de borde (`flat()` blobs aguaClara bajo las orillas).
- [x] Papel picado con troquelado real (medallón + 2 ojales + diamante como
      holes del shape).
- [x] Tipografía de letreros serif gruesa (Georgia 900).
- [x] Piedras del camino más orgánicas (irr 0.38, 2 tonos, rotación).
- [x] Micro-interacciones en el motor: rebote de cartón al tocar puesto
      (squash con decay) y highlight de hover +5% en desktop
      (`hover:hover and pointer:fine`), cursor pointer. Mapa `fx` por raíz
      de puesto, se aplica DESPUÉS de las animaciones de escena.
- [x] Viñeta: overlay radial-gradient dentro del host 3D en GameCanvas
      (pointer-events-none, igual al prototipo aprobado).

### P2 — Axolotitos puppet billboard 2D — ✅ HECHO (base)
- [x] `world3d/AxolotitoBillboard.ts`: plano con puppet de papel pintado en
      **Canvas2D propio** (decisión: 4 CanvasTextures por axolotito — frente
      pose A/B, frente parpadeo, espalda — y swap de `material.map`; NO se
      rendereó el rig Pixi offscreen para no acoplar motores; solo se reusan
      `skinToTint`/`gillAccent` de `world/puppet/paperParts`). `setWalk(dx,dz)`
      da la espalda al alejarse (dz<0) y espeja por dx. El motor fija el yaw
      de cámara vía `World3DScene.billboards` (deben colgar del root).
- [x] Tenderos en las 5 anclas `attendant:<id>` (skins fijas por puesto) con
      idle (respiración, vaivén de branquias por swap de pose, parpadeo);
      tocarlos dispara el hotspot de su puesto.
- [x] Transeúntes: hasta 4 axolotitos del usuario (no huevos, seed
      determinista por id) deambulan por la plaza con pasitos y pausas;
      espalda al caminar hacia el fondo. Snapshot al entrar a la zona (si
      cambian los axolotitos no se refresca hasta re-entrar — aceptado).
- [x] Sombra de contacto elíptica bajo cada billboard.
- [x] **Puppet rediseñado (2026-06-12)**: rig cut-out por capas en
      `world3d/puppet/` (poses, animations, axolotitoPainter, frameAtlas,
      parts/*). Atlas único de ~21 frames por puppet (una CanvasTexture,
      cambio de frame = texture.offset). Estados `setState("idle"|"walk"|
      "swim"|"sleep")`: caminado real en 2 patas de perfil (6 frames,
      piernas alternadas, lean 8°), nado horizontal (4 frames, cola
      propulsando), dormir acostado. Vista `side` nueva con histéresis en
      `setWalk` (side si |dx|>0.45|dz|). Las escenas ya NO hacen brinquitos
      manuales de position.y.
- [x] ADN visual completo: las 7 dimensiones (gill/eye/mouth/tail/forehead/
      limb + skin) renderizan variantes procedurales distintas por capas.
      `BillboardDNA` extendida (todo opcional — tenderos con skin+seed
      siguen igual); Santuario las recibe gratis vía `AxolotitoData`.
- [x] Contrato de sprites: `world3d/puppet/spriteContract.ts` +
      `docs/sprite_contract_axolotito.md` — 1 PNG por parte × vista con
      pivote (cut-out); los painters procedurales se sustituyen por
      drawImage sin tocar locomoción/atlas/escenas.
- [ ] (Mejora futura) cache de atlas por hash de ADN para compartir textura
      entre puppets idénticos (los 5 tenderos fijos se beneficiarían).

### P3 — Migrar Santuario al diorama 3D
- Mismo patrón que Tianguis (escena 3D + swap en zoneSettled). Conservar TODOS
  los contratos de datos: setAxolotitos/setCaveStatus/setDecoraciones/
  setAmigos, hotspots `nido-*`, `decor:<slot_id>`, mesa-amigos, eclosión.

### P4 — Migrar Pirámide (3 subzonas con paneo) + retirar Pixi
- Paneo de cámara entre subzonas en 3D (el motor ya tiene lerp de target).
- Al final: quitar pixi.js del bundle y limpiar `components/world/` muerto.

### F7 — Pulido móvil, accesibilidad, modo lite y limpieza — ✅ HECHO

- [x] prefers-reduced-motion: globals.css bloque; WorldAnchor sin scaleWithZoom bajo reduced motion.
- [x] Targets ≥44px: HudTop, BottomSheet handle, ShippingForm submit auditados y conformes.
- [x] Safe area: BottomSheet pb-safe; WorldAnchor clampa posición dentro de zona libre de HUD/dock.
- [x] Auto-degradación tier: qualityTier.ts initAutoDegradation/recordFrameMs; ThreeWorldEngine conectado; sessionStorage previene repetición.
- [x] A11y: aria-live en toasts, role="dialog"+aria-modal en BottomSheet, foco al abrir/retorno al cerrar.
- [x] Limpieza: paperWorld.ts, useSocial.ts, useReferrals.ts borrados; PAPER_WORLD/WORLD3D vars eliminadas.
- [x] hotspotRouter split: routes/{tianguis,santuario,piramide,cenote,mochila}.ts; main = 137L.
- [x] z-[literal] eliminados de play/world/ui.

### Limitaciones a11y

Las burbujas 3D (showBubbles del motor) no tienen equivalente de teclado — son elementos three.js sin
DOM y no pueden recibir foco. Toda acción destructiva pasa por `ConfirmCard` (DOM, focusable). Las
WorldCard de información son también DOM. Los usuarios de teclado pueden interactuar con toda la
economía del juego a través de las sheets (BottomSheet, ConfirmCard, WorldCard) que sí son DOM
accesible.

### P5 — Tarea taskboard
- task-1781252081-99 en el tablero — mantener actualizada con /taskboard
  (solo el usuario puede invocarlo; pedírselo cuando haga falta).

## Bitácora

| Fecha | Commit | Qué se hizo |
| :--- | :--- | :--- |
| 2026-06-12 | 278bd88 | Tianguis 3D: motor three.js + escena port del prototipo aprobado + swap Pixi↔three en GameCanvas + flags + docs/prototipos |
| 2026-06-12 | (este) | Checkpoint creado; flag WORLD3D agregado a .env.local del usuario; pendientes P1-P5 definidos |
| 2026-06-12 | 6a8cea8 | P1 completo: grano de papel por tier, fondo atardecer, colinas con más contraste, ondas+espuma de agua, troquelado real del picado, letreros serif, piedras orgánicas, hover+rebote de hotspots, viñeta en GameCanvas. Harness de captura de la escena TS real (esbuild+Playwright) |
| 2026-06-12 | (este) | P2 base: AxolotitoBillboard (Canvas2D, frente A/B + parpadeo + espalda), tenderos en los 5 puestos, transeúntes del usuario deambulando con espalda al alejarse, sombras de contacto, yaw de billboards en el motor |
| 2026-06-12 | (este) | Tianguis 3D pulido visual: copetes tradicionales en trajineras y overlays HTML/CSS en GameCanvas (guirnaldas animadas y listón inferior de papel) |
| 2026-06-12 | (este) | Tianguis 3D adaptabilidad y refinamiento: puestos compactados en X, zoom automático responsivo en pantallas ultraestrechas (Galaxy Fold/Pixel 7), agua en capas delgadas de papel y remoción del listón inferior |
| 2026-06-12 | (este) | Tianguis 3D pulido final: removidas etiquetas de esquina, 2 trajineras únicamente, letrero de trajineras ensanchado de poste a poste, reubicado puesto de sobresitos en tierra y corregida altura de tenderos en Reciclón, Sobrecitos y Webitos |
| 2026-06-12 | (este) | Efectos subacuáticos en ThreeWorldEngine: implementado fog verde de profundidad, gradiente de Xochimilco turbio para fondo, iluminación acuática bioluminiscente, refracción de luz animada en tiempo real y sistema optimizado de partículas de burbujas flotantes |
| 2026-06-12 | (este) | Tianguis 3D zoom móvil ajustado: reducido minW a 6.0 en ThreeWorldEngine para acercar la cámara y mejorar visibilidad en pantallas estrechas como Galaxy Fold 5 |
| 2026-06-12 | (este) | Ajuste estético subacuático: aclarados los colores del agua y neblina hacia turquesa/esmeralda cristalino y potenciada la intensidad luminosa para evocar un Xochimilco pre-hispánico mágico y alegre |
| 2026-06-12 | (este) | Corrección de visuales subacuáticos: reemplazada neblina exponencial por neblina lineal (THREE.Fog) para mantener nítido el primer plano y evitar que se opaque, y desvinculada la niebla de las burbujas para que resplandezcan siempre |
| 2026-06-12 | (este) | Rediseño puppet Axolotito: rig cut-out en world3d/puppet/ (atlas de frames única textura), caminado bípedo real de perfil + nado horizontal + sleep vía setState, vistas front/back/side con histéresis, 7 dimensiones de ADN visibles (27 variantes procedurales), contrato de sprites por parte (docs/sprite_contract_axolotito.md); Tianguis/Santuario/Pirámide migradas (sin brinquitos manuales). Harness dedicado _harness_puppet.ts (untracked, modos ?dna / ?anim) |
| 2026-09-09 | (este) | F2 Tienda diegética: EngineContext + WorldAnchor (DOM anclado al 3D, onAfterRender) + ConfirmCard + WorldCard + WorldCardsProvider (único card a la vez, cierra con focus/sheet); hotspots.ts ampliado (pack-menu, odds, reciclon, forge, p2p, forja-yunque); hotspotRouter extenso con buy-booster/buy-egg/reciclon/forge/p2p (ConfirmCard + storeService); SantuarioScene3D.attachEngine → engine.showBubbles para amigos; TianguisScene3D: yunque forja-yunque, packs sin badges de precio clicables, setMarketListings (letreros P2P en trajineras); storeService: recycleCards, redeemTickets, meltCard, forgeCard, fetchInventoryListings, buyMarketListing, cancelMarketListing; "tienda" eliminado de LegacyTab, SheetHost y routeLegacyTab (redirige a FOCUS tianguis); page.tsx: WorldCardsProvider + GameCanvasWithCards (useWorldCards); tsc limpio, eslint sin errores nuevos |
| 2026-09-09 | (F2 cierre) | Correcciones F2: (1) Endpoints P2P corregidos en storeService.ts — `/market/inventory/{id}/buy`, `/market/inventory/{id}/cancel`, `/board/{id}/buy`, `/board/{id}/cancel-sale`. (2) Ancla WorldCards: ThreeWorldEngine.lastHit (último hit 3D), expuesto en GameCanvasHandle.lastHit(); router usa hit real en buy-booster/buy-egg y todos los casos. (3) inventory_item_id: router usa campo correcto del backend; tras compra muestra WorldCard con "Abrir ahora" (→ openBooster → startUnboxing) / "Guardar en mochila"; UnboxingModal montado en GameCanvasWithCards. (4) Archivos borrados: Store.tsx, ReciclonPanel.tsx, MarketP2P.tsx, CryptoCheckout.tsx, hooks/useStore.ts, hooks/useMoonPayWidget.ts, components/store/*. (5) Culling por área A2 en GameCanvas.focus(): tier ligera→solo área enfocada + contigua, media/alta→todo visible. (6) mark() en lugar de stallId: TianguisScene3D, SantuarioScene3D, PiramideScene3D migrados completamente; nestAction() helper en Santuario; legacyParse eliminado de hotspots.ts y ThreeWorldEngine; fallback stallId removido de stallRootAt/resolveAction. tsc limpio, eslint sin errores nuevos en archivos modificados. |
| 2026-09-09 | (este) | F8 Revelados 3D: UnboxingScene3D.ts (sobre con rasgado drag→flap rota, cartas en abanico tap-para-voltear, halos por rareza, badge NUEVA, resumen) + CapsuleReveal3D.ts (cápsula esfera cae con rebote, tap→abrir→premio, triple suerte secuencial, halo+burst legendaria). ThreeWorldEngine: showOverlayGroup/hideOverlayGroup + overlayInfo() + tap routing al overlay mientras activo. hotspotRouter: ctx.playUnboxing/playCapsule (F8) con fallback a startUnboxing/startGashapon. page.tsx: eliminados useUnboxing/UnboxingModal/GashaponRevealHost; buildCtx instancia UnboxingScene3D/CapsuleReveal3D del motor. Borrados: ui/UnboxingModal.tsx, hooks/useUnboxing.ts, gashapon/{GashaponRevealHost,RevealSequence,CapsuleDropPhase,CapsuleOpenPhase,PrizeRevealPhase,LegendaryOverlay,Particles}.tsx. tsc limpio; sin errores nuevos de eslint; grep de los borrados vacío (solo comentarios). |
| 2026-09-09 | (F0 mundo-continuo) | Plan mundo continuo (`C:\Users\imzet\.claude\plans\eres-un-experto-dise-ador-twinkly-sunset.md`). F0: reducer `state/worldState.ts` (focus/sheet/game) reemplaza tabActiva×panelVisible×modales; `SessionContext`; poll único `useActiveGame`; `Dock` (3 áreas + JUGAR), `HudTop`, `SheetHost` (un solo sheet, paneles legacy adentro), `MpCheckoutSheet` consume `/payments/mercadopago/packs`; `hotspotRouter.ts` único switch; z-index tokens `--z-*`; 24 archivos huérfanos borrados; bugs `inventario`, post-tutorial vacío, saldo del editor, `useRealtime`, poll duplicado. Pendiente F1: diorama continuo. |
| 2026-09-09 | (F1 diorama continuo) | Diorama continuo sin cortina: `hotspots.ts` con `HotspotAction` tipado + `legacyParse`; `ThreeWorldEngine` actualizado (home/setHome, focusPoint/focusObject, lockCamera, bounce público, sunLight+bubbles siguen camTarget, showBubbles/hideBubbles in-world, onAfterRender, spawnBubbleBurstAtNdc solo en group.children); `WorldScene3D.ts` nuevo (~220 L) monta las 3 escenas en x=-22/0/+22, stallFocus "area:*", carga diferida con requestIdleCallback, setAreaVisible adaptativo por tier; `GameCanvas.tsx` reescrito (sin PaperCurtain, sin zoneToMacro/navigateToMacro, handle nuevo con focus(key)/engine()); `hotspotRouter.ts` → `routeHotspot(action, ctx)` switch exhaustivo; `app/play/page.tsx` usa onHotspot + focus("area:*"); `types/santuario.ts` absorbe CaveStatusData/DecoracionesData; `SantuarioScene3D.ts` actualiza import. Borrado: `PaperCurtain.tsx`, estilos `.paper-curtain` en globals.css. tsc+eslint limpios. |
| 2026-09-09 | (F3 mochila) | F3 Mochila diegética + tablas: cardTextures.ts (LRU por tier 54/32/16, SRGBColorSpace, mipmaps off en ligera); MochilaScene3D.ts (~340 L, petate ovalado, álbum flotante, tablitas boardTexture, pila sobres, tarro staking, swipe abanico, animate); boardTexture() en paperPrimitives.ts; ThreeWorldEngine: setDragHandler + onPointerMoveForDrag; WorldScene3D: setInventory/openAlbum/closeAlbum/setAlbumPage + MochilaScene3D en grupo Santuario + stallFocus["mochila"]; GameCanvas handle ampliado; hotspots.ts: album, album-page, card, board, board-new, slot-unlock, pack, staking; hotspotRouter: handlers exhaustivos F3 + refreshInventory en ctx + empty cierra álbum + routeLegacyTab mochila→FOCUS santuario; useMochila.ts (~70 L hook fino); ShippingForm.tsx extraída de BurnCeremony; TextSheet.tsx BottomSheet mínimo; SheetHost: board-editor/burn-shipping/text implementados; page.tsx: MochilaFloating eliminada, useMochila + refreshInventory + efecto de carga al enfocar Santuario. tsc limpio, eslint sin errores nuevos en archivos F3. |
| 2026-09-09 | (F3 cierre) | Sobres abren con id de catálogo (`/shop/booster/open` lo exige); borrados `Inventory.tsx`, `inventory/*`, `MochilaFloating`, `BurnCeremony`, `useInventory`; `'mochila'` fuera de LegacyTab (ruta → spot `mochila`). |
| 2026-09-09 | (F4 pre-partida) | F4 Pre-partida diegética + salas hosteadas: playRules.ts, multiplayerService.ts, CenoteScene3D.ts (~400 L), 18 nuevas HotspotActions F4, hotspotRouter.ts ampliado, worldState.ts (multiplier en PlayDraft + SET_GAME a mesa-partida), PiramideScene3D.ts (buildPortal + CenoteScene3D lazy), WorldScene3D.ts + GameCanvas.tsx (handle F4), useLobby.ts (poll 5s), BudgetSheet.tsx, GameTable.tsx (cpu/solo/multi/lobby wrappers), SheetHost.tsx (budget activado), page.tsx (GameTable + draft sync + inventario al cenote). tsc limpio, eslint sin errores nuevos. |
| 2026-09-09 | (F4 cierre) | F4 defectos cerrados: (1) JUGAR worldCards stub corregido — Dock movido dentro de GameCanvasWithCards (usa useWorldCards() real; buildCtx() leído solo en callbacks, no en render). (2) mochilaDataRef→useState(mochilaData); allCards con forma correcta { id, name, item_metadata:{numero_loteria} } que consume useCpuGame. (3) Borrado: PlayMode.tsx, WizardDots.tsx, AxoStatusBar.tsx, screens/{AxoSelectScreen,ModeSelectScreen,BoardSelectScreen,SalaSelectScreen,SettlingScreen,BudgetScreen}.tsx; BudgetScreen inlineado en BudgetSheet.tsx. (4) worldState: "jugar" fuera de LegacyTab, kind:"session" fuera de GameLock, isGameSheet/session path fuera del reducer; FOCUS durante partida permite cenote+mesa-partida. SheetHost: PlayMode import borrado, closable=true fijo, onGameSessionChange fuera de SheetHostExtras. hotspotRouter routeLegacyTab: "jugar"→FOCUS cenote. page.tsx: gameSessionActive/setGameSessionActive/onGameSessionChange eliminados. (5) Liquidacion: axo-settle en hotspotRouter.ts llama multiplayerService.settle y refresca saldos — ya completo desde F4. tsc limpio, eslint sin errores nuevos en archivos tocados. |
| 2026-09-09 | (F6a Santuario diegético) | F6a: hotspots.ts: 35 nuevos HotspotAction kinds (egg-hatch/padrino/accelerate, axo-study/rest/unstake/claim/set-main/equip/cave/stats, decor-set/buy, settings/quality/sound/tutorial/logout, moon, friend-request, basket-search/invite, legacy-claim, earn). ThreeWorldEngine: applyQuality() en vivo (pixelRatio+shadowMap+fpsCap+burbujas, sin reload). decorService.ts: nuevo (fetchDecoraciones/Inventory/Catalog, updateDecoraciones, buyDecorItem; extraído de DecorSlotPanel). SantuarioScene3D: Banca del abuelo (box madera x=-5,z=5 + letrero ⚙ Ajustes, stallFocus settings-bench) y Luna diegética (CircleGeometry billboard 1.2r + halo pulsante, stallFocus moon; ambos con mark). hotspotRouter.ts: handlers exhaustivos F6a + nest ahora muestra burbujas (locked→ConfirmCard expand, empty→WorldCard tianguis, egg→bubbles 🐣👑⚡, axo→bubbles) + decor case carga inventario bajo demanda + basket muestra bubbles solicitudes + friend visit→WorldCard + routeLegacyTab (santuario/criadero→FOCUS area, amigos→FOCUS basket, gana→FOCUS mochila) + RouterCtx (applyQuality, onResetTutorial, logout). worldState.ts: LegacyTab queda "rankings"|"gashapon"; Sheet pierde kinds "settings"/"decor"; LegacyPayload limpiado. SheetHost.tsx: quitados Santuario/AmigosPage/EarnHub/SettingsModal/DecorSlotPanel; solo Rankings+Gashapon en legacy. page.tsx: LunarFloating quitado; reload→applyQuality en vivo; onSettings→FOCUS settings-bench; GameCanvasWithCards recibe onResetTutorial+logout; decorNonce eliminado. Borrados: Santuario.tsx, SettingsModal.tsx, EarnHub.tsx, ImprintingProgress.tsx, world/hud/LunarFloating.tsx, world/hud/DecorSlotPanel.tsx, social/AmigosPage.tsx, social/FriendCaveView.tsx, components/santuario/*. tsc limpio, eslint sin errores nuevos. |
| 2026-09-09 | (F6b Pirámide diegética) | F6b: hotspots.ts: nuevos kinds vip/vip-claim-daily/vip-upgrade/vip-auto-renew/vip-status, podium-rank, gashapon con tier tipado, gashapon-roll/triple/odds. PiramideScene3D: shrine→Altar de Jade (jade emissive, mark vip, letrero 💎 VIP, stallFocus vip-altar); setVipTier() cambia emissive por tier; gashapons marcan {kind:"gashapon",tier}. WorldScene3D+GameCanvas: setVipTier threadeado. hotspotRouter: handlers vip (fetchVipStatusAPI → burbujas gestión/compra), vip-claim-daily/upgrade/auto-renew/status, podium (burbujas Nivel/Tablas/Racha), podium-rank (WorldCard scrollable 4–20), gashapon (burbujas Tirar/Triple/Odds), gashapon-roll/triple (POST /shop/capsule/roll|triple-suerte → startGashapon), gashapon-odds (WorldCard odds+pity); RouterCtx: startGashapon; routeLegacyTab: rankings/gashapon/vip→FOCUS spot diegético. GashaponRevealHost.tsx nuevo (useGashaponReveal hook + host DOM con RevealSequence+LegendaryOverlay). worldState.ts: Sheet pierde kinds "vip" y "legacy"; LegacyTab y LegacyPayload eliminados. SheetHost: vip/legacy/Rankings/Gashapon eliminados; solo cases funcionales. page.tsx: VipChip.onOpen→FOCUS vip-altar; setVipTier push al canvas; GashaponRevealHost montado en GameCanvasWithCards; startGashapon en buildCtx. ToastContext: VipNotification de @/types/vip. Borrados: VipModal.tsx, hooks/useVip.ts, Rankings.tsx, Gashapon.tsx, components/vip/*. tsc limpio, eslint sin errores nuevos. |
| 2026-09-09 | (F5 mesa anclada) | F5 Mesa de partida anclada al 3D: skinColors.ts: robot:0x8a93a6. CenoteScene3D: getMesaObject()/setTable(seats)/setMarks(axoId,n)/reactAt(axoId,emoji)/setGriton(emoji|null) + gameSeatList/gameSeatBills/gameSeatSigns; bots con skinColor:"robot"+textPlane🤖; reactAt flota emoji 1.2s sobre silla. PiramideScene3D/WorldScene3D/GameCanvas: F5 API threadeada. types/game.ts: OpponentInfo movido aquí; OpponentStrip re-exporta. LoteriaBoard: tamaño `lg` (w-[min(20vw,88px)] h-[min(20vw,88px)] aspect-square, gap-1.5) ≥44px en 360px. GameTable: useMesaAnchor hook inline + lockCamera(true)/focus("mesa-partida") al montar (no-lite); tier ligera: setUiPaused(true)+visibility:hidden canvas; WorldAnchor-style con mesaGroup cuando mesa lista; fallback fixed. CpuGameWrapper/ManualGameWrapper/AutoGameWrapper: canvasRef prop + useEffect setTable/setMarks. GameScreen.tsx adelgazado (~923 L): borrado CenoteRoom branch + seats memo; jugador muestra LoteriaBoard lg; franja DOM oponentes en tier ligera; reacciones rápidas 5 emojis ≥44px; ChatFeed colapsable. page.tsx: shouldHideCanvas eliminado; setUiPaused para sheet abierto en tier ligera. Borrado: multiplayer/{CenoteRoom,CircularTable,TableSeat,CenoteBackground,GritonCharacter,RippleEffect,CasiCanto,PersonalityReactions}.tsx; chat/{QuickReactionWheel,SpeechBubble}.tsx. tsc limpio, eslint sin errores nuevos. |
| 2026-09-09 | (F7 pulido móvil) | F7 Pulido móvil, accesibilidad, modo lite y limpieza: (1) `prefers-reduced-motion`: globals.css bloque `@media (prefers-reduced-motion: reduce)` → 0.01s en animate-sheet-up/tab-fade/float-up/pulse y ~12 clases más; WorldAnchor.tsx ignora `scaleWithZoom` bajo reduced-motion. (2) Targets ≥44px: HudTop min-h-[44px] en todos los botones; BottomSheet handle convertido en button ≥44px min-h; ShippingForm submit min-h-[44px]; auditoría de Dock/BudgetSheet/MpCheckoutSheet/ConfirmCard/WorldCard (ya conformes). (3) Safe area: BottomSheet `pb-[env(safe-area-inset-bottom)]`; WorldAnchor clampa posición proyectada dentro de zona segura (HUD 56px + 8px, Dock 72px + 8px, laterales 8px). (4) Tier ligera auto-degradación: `qualityTier.ts` exporta `initAutoDegradation`/`recordFrameMs`; ThreeWorldEngine lo invoca — si ≥8 frames consecutivos >40ms en primeros 10s baja un nivel; guarda en `sessionStorage` para no repetir; `localStorage['axolotto_world_quality']` sigue siendo override manual. (5) A11y: `aria-live="polite"` en contenedor top de toasts (ToastContext); `aria-label` en botones HudTop/HudTop-settings (ya tenían); BottomSheet: `role="dialog"` + `aria-modal` + `aria-label`, foco al handle-cerrar al abrir, retorno al elemento disparador al cerrar. (6) Limpieza: borrados `lib/paperWorld.ts`, `hooks/useSocial.ts`, `hooks/useReferrals.ts`; eliminados `NEXT_PUBLIC_PAPER_WORLD`/`NEXT_PUBLIC_WORLD3D` de `.env.local`; comentario limpiado en globals.css y OpponentStrip.tsx; nota de cierre en `docs/plan_migracion_estilo_diorama_isometrico.md`; `_world3d_bundle.js` y artefactos harness añadidos a `.gitignore`. (7) hotspotRouter split: 2048L → 137L; `components/play/routes/{tianguis,santuario,piramide,cenote,mochila}.ts` (cada uno exporta `route<Area>(action,ctx):boolean`); main router tiene switch de 3 casos + default que delega; helpers `_enterGame`/`_joinHostedRoom` en cenote.ts. (8) z-[literal] eliminados de play/world/ui: grep limpio. tsc limpio; eslint sin errores nuevos en archivos modificados. |
