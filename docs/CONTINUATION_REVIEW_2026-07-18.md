# Revisión de continuidad — transición no-apuestas de Axolotto

**Fecha:** 18 de julio de 2026
**Base reconstruida:** commits `e69f02c`, `e3c0a80`, `0f9f0d1` y `68f6007`
**Decisión normativa:** `ADR-001-NON_GAMBLING_PRODUCT_MODEL.md`
**Estado:** GO para desarrollo y pruebas privadas gratuitas; NO-GO para cobros,
marketplace, payouts, beta social con menores, testnet pública con activos o mainnet.

## 1. Propósito

Este documento continúa la auditoría del 15 de julio después de perderse la
conversación original. No reemplaza la auditoría integral ni constituye opinión
legal. Registra qué se volvió a verificar en el repositorio, qué se corrigió en
este corte y cuál es el siguiente orden de trabajo seguro.

## 2. Estado reconstruido

Los entregables descritos en la conversación anterior sí existen y están
comprometidos:

- `e69f02c` — auditoría integral 360°;
- `e3c0a80` — custodia/burn de contratos y no-transferibilidad AXF/FRJ;
- `0f9f0d1` — baseline gratuito `non_gambling` y guards fail-closed;
- `68f6007` — ADR, guía legal y estado de implementación.

El árbol aparentaba tener cientos de modificaciones, pero la comparación
`git diff --ignore-space-at-eol` confirmó que eran cambios CRLF sin contenido.
Los cambios semánticos de este corte comienzan después de `68f6007` y no deben
atribuirse a los commits anteriores.

## 3. Hallazgos nuevos y correcciones de este corte

### 3.1 Checkout/pagos legacy habilitables por configuración — corregido

Antes de este corte, `PRODUCT_MODE=non_gambling` todavía aceptaba
`ENABLE_FIAT_PAYMENTS=true` o `ENABLE_CRYPTO_CHECKOUT=true` si se llenaban
algunos strings legales/proveedor. `main.py` montaba las rutas por esos flags.

Eso era especialmente peligroso porque el checkout actual no es el catálogo
fijo del modelo nuevo: vende packs AXF, incluye un pack llamado `jackpot`, bonus
de primera compra y flash sale; además conserva deuda de unidades/finality.

Corrección aplicada:

- `non_gambling` rechaza fiat, checkout cripto, recompensas tokenizadas de
  gameplay y promociones tokenizadas;
- checkout, pagos y marketplace legacy sólo se montan en
  `legacy_simulation` + chain local;
- el servicio de checkout comprueba también `require_legacy_local`, como
  defensa si alguien lo invoca fuera del router;
- datos de entidad, términos o KYC no desbloquean estas rutas.

El futuro comercio de creadores debe nacer como un modo y dominio separado,
con catálogo fijo, orden concreta, ledger fiat doble-entry y launch gate. No se
deben relajar estos guards para reutilizar el checkout anterior.

### 3.2 Gameplay rewards podía reabrir yield pasivo — corregido

Los reclamos VIP diarios y el staking de tablas usaban
`ENABLE_GAMEPLAY_TOKEN_REWARDS`. Ese flag representa actividad de juego, no
rendimiento por tenencia. Activarlo podía reabrir emisión pasiva aunque
`ENABLE_PASSIVE_TOKEN_REWARDS` siguiera apagado.

Los endpoints y servicios de VIP/staking de tablas ahora exigen el flag pasivo.
Una regresión prueba que `gameplay rewards=true` y `passive rewards=false` sigue
rechazando los tres reclamos antes de tocar la base de datos.

### 3.3 La fuente de verdad de agentes seguía en el producto anterior — corregido

`CLAUDE.md`, el brief auto-inyectado, los agentes de economía/diseño y el índice
de la wiki seguían promoviendo buy-ins, jackpot, staking, VIP yield, loot boxes
y MoonPay. Eso podía hacer que una futura sesión reintrodujera funciones ya
descartadas.

Se realizó un corte documental completo:

- ADR-001 y el estado de implementación pasan a ser fuentes normativas;
- GDD, VIP, tokenomics, wiki económica y simulaciones anteriores quedan
  marcados como históricos cuando contradigan el ADR;
- los agentes de backend, frontend, contratos, seguridad, DevOps y QA dejan de
  tratar MoonPay, Plasma, checkout, jackpot, VIP/yield y P2P como rutas vigentes;
- economía ahora se evalúa por liabilities, reservas, ventas fijas, refunds,
  chargebacks y Creator Earnings;
- diseño y QA quedan limitados al juego gratuito, progresión no canjeable,
  accesibilidad, seguridad infantil, contenido conocido y regresiones negativas
  para toda economía legacy.

### 3.4 Alta gratuita todavía creaba wallet y exponía promociones — corregido

La configuración de Privy creaba una wallet embebida para toda cuenta al iniciar
sesión. Además, la landing y el final del tutorial todavía podían mostrar código
de Corcholata, kit premium, compra de FRJ o la idea de pasar a un “juego real”.

Corrección aplicada:

- iniciar sesión ya no crea wallet automáticamente;
- el acceso sin código entra al juego gratuito y no queda atrapado en el panel;
- códigos, previews y recompensas promocionales se muestran sólo cuando la
  política explícita los permite; ante error de política permanecen ocultos;
- el tutorial `non_gambling` termina directamente en juego gratuito;
- la bifurcación económica sólo sobrevive etiquetada dentro de
  `legacy_simulation` local;
- se eliminaron los claims de precio por partida, compra de FRJ, kit premium y
  “juego real” de las superficies modificadas.

Esto resuelve el P0 de alta básica, pero no sustituye la integración pendiente
de un flujo futuro de wallet voluntaria.

### 3.5 Capacidades por cuenta ignoradas por la UI — corregido

`/auth/sync` ya devolvía nueve permisos derivados por el servidor, pero la UI
los descartaba y cada componente volvía a consultar por separado la política
global. Se añadió un contexto de cuenta fail-closed y un provider único de
política:

- sólo el booleano literal `true` habilita un permiso;
- cada respuesta reemplaza el objeto completo, por lo que un payload parcial
  revoca grants anteriores;
- ambos sync existentes hidratan los permisos y cada identidad Privy remonta el
  árbol protegido, por lo que respuestas tardías, callbacks y estado de la
  cuenta anterior quedan inertes;
- un fallo de refresh conserva únicamente el último `can_play` confirmado,
  revoca permisos económicos y reintenta el sync con backoff de 5 a 60 segundos;
- capacidades económicas efectivas requieren `global AND cuenta`;
- checkout cripto exige además permiso explícito de wallet;
- usar/rentar en marketplace y publicar para venta se mantienen como permisos
  distintos;
- la tienda FRJ de progresión no se confunde con permiso para adquirir AXF,
  incluso en los hotspots y objetos del mundo 3D;
- los consumidores pueden distinguir política global, capacidades efectivas y
  si la cuenta ya fue hidratada.

La política global ahora se carga una sola vez para el árbol React, en lugar de
una petición por cada uno de sus numerosos consumidores, y se revalida por TTL,
foco, reconexión y visibilidad con retry exponencial.

## 4. Bloqueos técnicos que permanecen

### P0/P1 — Alembic no tiene un bootstrap completo

El fallo en `37751e240bf6` no es aislado. La historia nunca crea varias tablas
antes de alterarlas, entre ellas `playerboard`, `multiplayergamelog`, `gameroom`
y `friend_relations`. Reparar sólo la primera movería el error a otra migración.

Ruta recomendada, sujeta a respaldo y aprobación explícita:

1. capturar una copia verificable de la DB de desarrollo existente;
2. generar una migración baseline del esquema actual para instalaciones nuevas;
3. conservar una transición/stamp documentado para la DB existente;
4. probar dos caminos PostgreSQL reales: base vacía → head y snapshot existente → head;
5. retirar gradualmente `create_all` y DDL dinámico de startup;
6. añadir el smoke test de migración a CI.

No se modificó el historial en este corte porque un squash o rebase de revisiones
puede romper la DB existente y necesita una ventana de migración acordada.

### P1 — Clasificación de la suite backend sigue pendiente

Se añadió `backend/pytest.ini` con `testpaths = tests`, por lo que `pytest`
desde `backend/` ya no recoge `app/scripts/test_models.py` y descubre 886 tests
reales. Aún falta convertir el resultado completo en un baseline estable con
JUnit por commit y clasificar cada familia de fallos por causa raíz.

### P1 — Faltan capacidades sociales explícitas

Las capacidades económicas ya se propagan a la UI, pero el backend no devuelve
`can_use_social`, `can_chat` ni `can_publish_ugc`. No es correcto inferirlas de
`age_assured` o `guardian_consent_required`: deben derivarse explícitamente de
edad, consentimiento, suspensión/moderación y política de producto antes de
habilitar Amigos, likes, visitas, chat o UGC en una beta pública.

### P1 — Menores, privacidad y moderación son scaffolding

Existen campos y guards iniciales, pero faltan:

- proveedor/método/evidencia mínima de age assurance;
- consentimiento parental versionado y verificable;
- endpoints y expediente append-only de aceptación legal/KYC;
- perfiles privados por defecto y gates sociales por edad;
- reporte, revisión humana, conservación limitada de evidencia y escalamiento;
- términos, privacidad y soporte realmente navegables.

Por eso la autorización actual es para pruebas privadas gratuitas, no para una
beta pública social dirigida o accesible a menores.

### P1/P0 mainnet — autoridad chain todavía es objetivo

Faltan receipt/finality general, indexador reconstruible, reconciliación y pausa
automática. Los contratos aún requieren roles separados, caps, pause, timelock,
Safe/multisig y restricción de NFTs/cartas. `CHAIN_ECONOMY_AUTHORITATIVE=true`
no significa que ese protocolo ya esté terminado.

## 5. Modelo económico que debe guiar el trabajo futuro

Flujo piloto recomendado para minimizar ambigüedad contable:

`MXN → orden de artículo fijo → entrega → comisión/reserva/impuestos → Creator Earnings MXN`

No usar AXF como puente en el primer piloto hasta resolver atribución de lotes,
refunds y chargebacks. La decisión final requiere contador, abogado y PSP.

Aunque no haya fondo de premios, sí hace falta reserva para:

- créditos comprados no consumidos;
- órdenes pagadas no entregadas;
- Creator Earnings pendientes;
- devoluciones y contracargos;
- impuestos y fraude.

## 6. Siguiente orden recomendado

1. **Baseline QA:** guardar JUnit por commit y clasificar los fallos completos
   por causa, no por archivo.
2. **Plan de migración Alembic:** decidir baseline/snapshot con respaldo antes
   de editar la historia.
3. **Privacidad y social seguro:** añadir capacidades sociales explícitas,
   superficies legales, moderación y gates por edad antes de beta pública.
4. **Finality/reconciliación:** sólo después, preparar activos y operación chain.
5. **Creator pilot:** nueva arquitectura tras entidad, counsel, contador y PSP.

## 7. Evidencia de verificación de este corte

- Tests focales de política, cuenta, guards económicos y unwind de staking:
  **47 passed**.
- Compilación Python del árbol `app`: correcta; sólo aparecieron warnings
  históricos por secuencias de escape en scripts auxiliares.
- Descubrimiento de `pytest` desde `backend/`: correcto, **886 tests** en el
  corte final.
- Suite backend completa paralela: alcanzó aproximadamente **97%** pero agotó
  el límite de 15 minutos, por lo que no se atribuye un conteo final falso.
  Una corrida `-x` aisló dos fallos legacy iniciales (cuota de sala y unidades
  AXF): **290 passed, 2 failed** antes de detener trabajadores.
- Frontend TypeScript (`tsc --noEmit --incremental false`): correcto.
- Build de producción Next.js 16.2.2: correcto; compiló, validó TypeScript y
  prerenderizó las nueve páginas/rutas estáticas esperadas.
- ESLint focal de política, capacidades, landing, acceso, Privy, tutorial y
  tienda oficial: correcto.
- Pruebas puras de normalización, AND, revocación y permisos por moneda:
  **6 passed**.
- `app/play/page.tsx`, `Inventory.tsx` y `TianguisScene3D.ts` conservan deuda
  lint histórica fuera de este cambio; la corrida focal no añadió incidencias
  en las líneas modificadas.
- Las herramientas MCP `fog_*` exigidas por `AGENTS.md` no estuvieron
  disponibles. La cross-validación se hizo con inspección directa, búsqueda de
  usos, dos revisiones independientes y pruebas focales.
- Docker/Foundry no estuvieron disponibles desde esta sesión WSL; no se afirma
  una nueva verificación de migraciones PostgreSQL ni contratos.

## 8. Dictamen

La contención es ahora más fuerte: el baseline gratuito no puede montar el
checkout/pago/P2P legacy mediante variables y un flag de recompensas activas no
abre yield pasivo. El riesgo dominante pasa de “feature flag accidental” a
deuda explícita de base de datos, QA, compliance infantil, finality y
arquitectura de comercio nuevo.

El dictamen se mantiene:

- **GO:** desarrollo local y pruebas privadas gratuitas, sin valor.
- **NO-GO:** cualquier cobro, Creator Earnings, marketplace, payout, token
  transferible, testnet pública con activos, mainnet o beta social infantil.
