# Biblia visual y narrativa — Las 54 cartas de Axolotto

**Estado:** dirección aprobada; piloto y maestros #01–#09 completados  
**Fecha:** 25 de septiembre de 2026  
**Alcance:** juego digital por niveles, Lotería física y mural/póster modular

## 1. Visión

Las 54 cartas son habitantes de un mismo mundo acuático mexicano. Cada carta debe funcionar de tres maneras sin cambiar de identidad:

1. como ficha inequívoca dentro del juego digital;
2. como carta legible de una Lotería física;
3. como fragmento de un mural cuadrado donde todo el elenco interactúa.

La campaña conserva la Lotería de patrones. Adopta del modelo de niveles la progresión por regiones, tres estrellas, objetivos variables, dificultad gradual, ayudas anunciadas y rivales recurrentes. No se convierte en un `match-3` y ninguna carta altera el azar del mazo ni otorga valor económico.

## 2. Reglas visuales

- Silueta legible en móvil y al tamaño físico final.
- Un color dominante, una expresión y un verbo de acción por personaje.
- Rostro y al menos 80% del cuerpo dentro de la zona segura de su carta.
- Solo gestos, utilería, agua, listones, partículas y miradas cruzan a cartas vecinas.
- Iluminación, horizonte y materiales compartidos en todo el mural.
- Acabado original de gouache, papel recortado, tinta imperfecta, grano de risografía y papel amate.
- Sin estilos nombrados de series o artistas, sin acabado vectorial corporativo y sin 3D plástico genérico.
- Arte maestro sin texto. Número, nombre, marco y marcas de corte se agregan de forma determinista.
- Apto para público familiar: sin alcohol, apuestas, premios monetarios ni violencia realista.

## 3. Arquitectura de activos

Cada carta tendrá cuatro derivados de una misma identidad maestra:

- `character-master`: personaje completo con fondo transparente;
- `card-view`: exclusivamente el personaje sobre transparencia, sin entorno, conectores ni partículas;
- `game-tile`: recorte simplificado de `card-view`, muy legible para móvil;
- `poster-vignette`: escena ambiental vertical usada solamente para estudiar el mural;
- `poster-layer`: personaje, utilería y efectos colocados dentro del mural.

La vista individual de carta nunca incluye chorros, plantas, arquitectura, confeti, papeles flotantes, salsa, burbujas ni efectos ambientales. Los objetos que el personaje viste, carga o necesita para definir su identidad sí permanecen. La continuidad entre cartas existe únicamente en el mural y los pósteres.

No se recortarán las cartas desde un único render del póster. El mural se compondrá con los mismos personajes maestros para conservar caras, proporciones y calidad.

## 4. Plano del mural

El mural usa una cuadrícula de 9 columnas por 6 filas. Nueve cartas verticales 2:3 por seis filas forman un conjunto cuadrado. La lectura es serpentina para mantener conectada la secuencia numérica.

```text
R1  01 02 03 04 05 06 07 08 09
R2  18 17 16 15 14 13 12 11 10
R3  19 20 21 22 23 24 25 26 27
R4  36 35 34 33 32 31 30 29 28
R5  37 38 39 40 41 42 43 44 45
R6  54 53 52 51 50 49 48 47 46
```

### Regiones

- **El Manantial, #1–14:** amanecer turquesa, juncos y primeras llamadas.
- **Los Canales, #15–27:** mediodía coral, trajineras, puentes y ritmo.
- **Jardín Nocturno, #28–40:** magenta e índigo, bugambilia, redes y retos traviesos.
- **Templo Lunar, #41–54:** obsidiana, oro y violeta; las rutas convergen en el Gran Canto.

Las fronteras entre regiones son diagonales. #14→#15, #27→#28 y #40→#41 funcionan como cartas puente.

## 5. Guardianes recurrentes

Los guardianes no sustituyen cartas del mazo. Son rivales externos y aparecen como cameos secundarios en el mural:

- Nube: Manantial y Jardín Nocturno.
- Tacho: Manantial y Jardín Nocturno.
- Candelaria: cierres de Manantial y Jardín Nocturno.
- Chispa: aperturas de Canales y Templo Lunar.
- Lola: Canales y Templo Lunar.
- Maestro Copal: cierres de Canales y Templo Lunar.

## 6. Roles de diseño de nivel

El rol orienta retos y narrativa; nunca modifica el orden del mazo ni la probabilidad de una carta.

- **Guía:** enseña o dibuja una ruta.
- **Ayuda:** pausa, resalta o reduce ruido de forma anunciada.
- **Obstáculo:** distracción visible, temporal y reversible.
- **Objetivo:** inspira un patrón o condición de estrella.
- **Historia:** abre rutas, activa sellos o conecta regiones.

## 7. Biblia de personajes

| # | Carta | Personalidad | Verbo | Rol | Conexión con la siguiente |
|---:|---|---|---|---|---|
| 01 | El Axolotl | Curioso, valiente, anfitrión | Emerger | Guía de la primera llamada | Su ola salpica a #02 |
| 02 | El Diablito | Travieso, competitivo, no maligno | Rebotar | Obstáculo de chispas falsas claramente señaladas | Rebota sobre la ola y enciende el letrero de #03 |
| 03 | La Jefa | Serena, estratégica, protectora | Dirigir | Guía que anticipa la ruta del patrón | Señala la agenda de #04 |
| 04 | El Godín | Ingenioso, acelerado, solidario | Organizar | Objetivo de ordenar cantos bajo presión | Sus papeles se vuelven confeti de #05 |
| 05 | La Piñata | Efusiva, generosa, caótica | Estallar | Ayuda que despeja ruido visual una vez | Sus listones pasan detrás de #06 |
| 06 | La Tlanchana | Enigmática, maternal, firme | Convocar | Historia del agua y primer gran misterio | Su corriente hace girar a #07 |
| 07 | El Trompo | Juguetón, persistente | Girar | Obstáculo de rotación visual sin cambiar identidades | Su espiral destapa a #08 |
| 08 | La Botella | Refresco retro, chispeante, optimista | Destapar | Ayuda de burbujas que resalta la zona objetivo | Sus burbujas caen en #09 |
| 09 | El Molcajete | Paciente, robusto, artesano | Triturar | Objetivo de reunir ingredientes/casillas indicadas | La salsa se desliza hacia #10 |
| 10 | El Chilaquil | Apapachador, torpe, entusiasta | Desenredarse | Obstáculo de capas que cubren pistas ya anunciadas | Levanta crema hacia #11 |
| 11 | El Aguacate | Noble, despistado, resiliente | Tropezar | Ayuda que enseña recuperación tras un error | Su semilla rueda a #12 |
| 12 | El Luchador | Teatral, justo, protector | Lanzarse | Objetivo de duelo de patrón | Aterriza sobre la sombra de #13 |
| 13 | El Sombrero | Elegante, fanfarrón, volador | Planear | Ayuda que proyecta un aro sobre la ruta útil | Su bordado se transforma en pétalo de #14 |
| 14 | La Catrina | Cálida, solemne, festiva | Danzar | Historia: despierta el Sello del Agua | Sus pétalos cruzan al maíz de #15 |
| 15 | El Maíz | Comunitario, luminoso, paciente | Brotar | Objetivo de construir una línea como milpa | Sus hojas sostienen la tela de #16 |
| 16 | La Bandera | Valiente, inclusiva, ceremonial | Ondear | Historia: abre el Festival de los Canales | Su viento comprime a #17 |
| 17 | El Acordeón | Sociable, rítmico, bromista | Expandirse | Obstáculo de ritmo acelerado anunciado | Sus notas desvían a #18 |
| 18 | La Chancla | Protectora, cómica, imparable | Volar | Obstáculo que cruza casillas como proyectil visible | Levanta polvo alrededor de #19 |
| 19 | El Firulais | Leal, hiperactivo, callejero | Perseguir | Ayuda que señala una carta cantada no marcada | Persigue la cola de #20 |
| 20 | El Michi | Astuto, digno, impredecible | Empujar | Obstáculo que mueve utilería, nunca marcas | Derriba la lima de #21 |
| 21 | El Chacmool | Antiguo, contemplativo, irónico | Equilibrar | Objetivo de centro y extremos | Su lima rebota en #22 |
| 22 | Los Tenis | Inquietos, coordinados, veloces | Correr | Obstáculo de llamadas rápidas | Sus chispas dibujan estrellas de #23 |
| 23 | La Luna | Soñadora, observadora, cambiante | Arroparse | Ayuda de pausa/respiro anunciada | Su nube forma la estela de #24 |
| 24 | El Colibrí | Preciso, impaciente, bondadoso | Zigzaguear | Guía de figuras complejas | Su pico toca el caparazón de #25 |
| 25 | La Tortuga Marina | Sabia, tranquila, viajera | Bucear | Ayuda que ralentiza brevemente el canto | Su corriente sirve el café de #26 |
| 26 | El Café | Servicial, madrugador, nervioso | Apresurarse | Ayuda que ilumina cartas recién cantadas | Su vapor forma el pulso de #27 |
| 27 | El Corazón | Sincero, perseverante, emotivo | Latir | Historia: activa el Sello del Camino | Su carta de amor vuela a #28 |
| 28 | La Salsa | Audaz, picante, exagerada | Propulsarse | Obstáculo que delimita zonas temporalmente | Su fuego derrite a #29 |
| 29 | El Chamoy | Dulce, pegajoso, oportunista | Estirarse | Obstáculo que une visualmente dos casillas | Atrapa el mango de #30 |
| 30 | El Aguachile | Aventurero, coral, juguetón | Surfear | Objetivo de seguir una ola de marcas | Su ola eleva a #31 |
| 31 | El Papel Picado | Delicado, alegre, mutable | Revolotear | Ayuda que revela la figura por perforaciones | Sus huecos enmarcan a #32 |
| 32 | El Músico | Criatura original, excéntrica, apasionada | Improvisar | Objetivo de secuencia rítmica | Su melodía vibra la red de #33 |
| 33 | La Araña | Metódica, tímida, brillante | Tejer | Obstáculo que conecta casillas sin bloquearlas | Su hilo sirve de puente a #34 |
| 34 | El Alebrije | Noble, impredecible, mágico | Saltar | Historia: guía entre fragmentos del jardín | Su estela enciende a #35 |
| 35 | La Estrella | Intrépida, optimista, veloz | Deslizarse | Guía de diagonales y Z | Cae en el chocolate de #36 |
| 36 | El Pan | Goloso, amable, intrépido; visualmente una concha | Zambullirse | Ayuda cuya onda despeja ruido ornamental | Su salpicadura despierta a #37 |
| 37 | El Tlacuache | Inventor, valiente, reciclador | Trepar | Historia: lleva la brasa perdida del festival | Su brasa tuesta a #38 |
| 38 | El Taco | Sociable, seguro, escurridizo | Derrapar | Objetivo de cerrar una línea antes de desarmarse | El cilantro cae sobre #39 |
| 39 | El Nopal | Tierno, prudente, involuntariamente punzante | Abrazar | Obstáculo de globos que cubren adornos, no cartas | Un globo explota sobre #40 |
| 40 | El Alacrán | Nervioso, ágil, incomprendido | Esquivar | Historia: protege la entrada del templo | La gota que esquiva riega a #41 |
| 41 | La Rosa | Elegante, determinada, generosa | Esgrimir | Objetivo de ruta entre espinas | Una espina golpea a #42 |
| 42 | La Calavera | Bromista, sabia, festiva | Carcajear | Obstáculo cuya mandíbula marca el compás | Su carcajada hace sonar a #43 |
| 43 | La Campana | Formal, poderosa, benevolente | Resonar | Guía audiovisual de las llamadas | Sus ondas agitan a #44 |
| 44 | El Cantarito | Familiar, fresco, hospitalario | Mezclar | Ayuda de agua frutal que activa Respiro | Salpica la cola de #45 |
| 45 | El Cacomixtle | Curioso, ladrón de utilería, encantador | Escabullirse | Obstáculo que roba un adorno y deja una pista | Huye por el rayo de #46 |
| 46 | El Sol | Grandioso, cálido, torpe | Estornudar | Historia: ilumina la cámara final | Su llamarada mueve a #47 |
| 47 | El Penacho | Ceremonial, vivo, guardián | Remolinar | Objetivo de patrón radial/cruz | Sus plumas caen dentro de #48 |
| 48 | La Chalupa | Tenaz, festiva, buena capitana | Remar | Guía que mueve la atención entre tablas | Su remo salpica a #49 |
| 49 | El Vocho | Nostálgico, atrevido, mecánico | Derrapar | Obstáculo de humo anunciado y breve | Su curva levanta a #50 |
| 50 | El Pejelagarto | Fiero, ancestral, independiente | Retorcerse | Objetivo de patrón sinuoso/Z | Su sedal jala a #51 |
| 51 | La Cobija | Protectora, soñolienta, aventurera | Rodar | Ayuda que protege de una distracción | Se desenrolla como ladera hacia #52 |
| 52 | La Maceta | Optimista, cuidadora, explosiva | Germinar | Historia: restaura el jardín del templo | Su enredadera eleva a #53 |
| 53 | El Elote | Carismático, callejero, bailarín | Patinar | Objetivo de cadena final de marcas | El queso cae sobre #54 como confeti |
| 54 | La Botarga | Absurda, energética, entrañable | Bailar | Final: reúne al elenco en el Gran Canto | Su pose devuelve la mirada a #01 |

## 8. Cambios de canon aprobados

- #08 es una botella de refresco de fruta, sin marca ni alcohol.
- #25 cambia de **La Caguama** a **La Tortuga Marina**.
- #32 es una criatura musical completamente original, sin parecido con personas reales.
- #44 contiene agua frutal; nunca mezcal.
- #36 conserva el nombre **El Pan**, representado como una concha dulce.
- #50 conserva el nombre específico **El Pejelagarto**.

Los IDs `numero_loteria` del 1 al 54 permanecen estables. Los renombres de catálogo deberán resolverse mediante migración explícita antes de sustituir arte en producción.

## 9. Especificación de impresión

- Carta terminada de referencia: 63 × 88 mm.
- Sangrado: 3 mm por lado.
- Resolución: 300 dpi como mínimo al tamaño final.
- Zona segura: 4 mm adicionales dentro del corte.
- Relación del arte: 2:3, reservando una banda segura para número y nombre.
- Máster: PNG/TIFF sin texto; archivo de imprenta posterior en CMYK con perfil acordado con proveedor.
- Prueba obligatoria: reducción física al 100%, contraste, lectura del nombre, distinción de silueta y prueba de corte.
- El mural maestro debe conservar capas y exceder ampliamente la resolución de la impresión objetivo; no debe ampliarse desde los WebP actuales.

## 10. Criterios de aceptación del piloto #01–#09

- Aparecen exactamente los nueve personajes, una vez cada uno.
- Cada personaje se reconoce al aislar su zona vertical.
- Agua, listones, burbujas, papeles y miradas crean continuidad sin cortar caras.
- Funciona como escena única sin necesitar marcos visibles.
- No contiene texto generado, marcas, alcohol, armas, apuestas ni recompensas.
- La versión física mantiene lectura de siluetas y expresiones.

## 11. Secuencia de producción

1. Aprobar el piloto visual #01–#09.
2. Fijar paleta, proporciones, materiales y diseño de marco.
3. Generar los 54 personajes maestros por separado.
4. Componer y revisar cada carta vertical.
5. Montar el mural 9×6 con las mismas capas.
6. Añadir número/nombre de forma determinista.
7. Preparar pruebas digitales, cartas con sangrado y pósteres.
8. Migrar catálogo y sustituir arte solo después de QA visual, funcional y de impresión.

## 12. Registro de producción

### Bloque piloto #01–#09

- Mural conceptual aprobado como base de dirección: `frontend/public/concept-art/cards-v2/pilot-01-09-mural.png`.
- Nueve personajes maestros generados en `frontend/public/concept-art/cards-v2/masters/`.
- Cada maestro mide 1024 × 1536 px, usa PNG RGBA y conserva transparencia real.
- Nueve ilustraciones verticales sin texto generadas en `frontend/public/concept-art/cards-v2/card-art/`.
- Se corrigió La Piñata para eliminar un personaje secundario no solicitado; todas las cartas tienen un solo protagonista.
- Nueve vistas limpias de personaje generadas en `frontend/public/concept-art/cards-v2/card-view/`; éstas son la fuente correcta para cartas físicas y fichas digitales.
- Las escenas en `card-art/` se reclasifican como viñetas de mural y no deben mostrarse como carta individual.
- Hojas de QA: `qa-masters-01-09.png`, `qa-card-art-01-09.png` y `qa-card-view-01-09.png`.
- Los archivos son capas de preproducción; todavía no sustituyen las cartas activas del juego.
- Siguiente fase: diseñar el marco determinista, añadir nombre/número, preparar sangrado y comprobar una impresión al tamaño físico.
