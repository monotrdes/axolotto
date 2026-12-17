# Plan de migración de Axolotto: cliente Godot + backend actual

Fecha: 12 de octubre de 2026. Estado: plan de ejecución; el cliente Godot todavía no está implementado.

## 1. Resultado que buscamos

Construir una aplicación Android nativa con Godot que permita jugar la campaña completa de Axolotto, usando las cuentas, reglas, colección y progreso del backend FastAPI/PostgreSQL actual. La web sigue operativa durante la transición y sirve como referencia funcional y vía de recuperación.

La mejora principal será audiovisual: una mesa de Lotería clara y táctil, Axolotitos y guardianes que reaccionan, regiones con movimiento y aperturas de sobres con dirección visual. El rendimiento se demostrará en dispositivos físicos; cambiar de motor no garantiza menor consumo.

La migración termina cuando una cuenta existente puede completar el recorrido admitido de la campaña en Android, alternar con la web sin duplicar recompensas y recuperar su partida después de una interrupción. Debe existir un build reproducible y una ruta de soporte y reversión comprobada.

## 2. Evidencia actual y límites de este plan

Esta revisión fue estática sobre el árbol de trabajo actual, que contiene modificaciones y archivos de campaña todavía sin commit. No se ejecutaron servidores, builds Android, pruebas de carga ni mediciones en producción. La fase 0 debe congelar una revisión reproducible antes de estimar la implementación con precisión.

| Área | Estado observado | Implicación |
|---|---|---|
| Entrada | `frontend/app/play/page.tsx` redirige a `/play/campaign` | Migrar la campaña visible, no el monolito legacy descrito en documentos antiguos |
| Cliente | `CampaignApp.tsx`, `CampaignMatch.tsx`, `CampaignCollection.tsx`, `CampaignToday.tsx` | UI HTML/CSS/React por reconstruir; comportamiento útil como referencia |
| Identidad | `CampaignAuthProvider.tsx`, `CampaignLogin.tsx`, `backend/app/core/auth.py` | Supabase para campaña; Privy queda como puente legacy aislado |
| Sesiones | `backend/app/services/campaign_session_service.py` | Mazo privado, reloj servidor, validación de marcas, control de dispositivo y deduplicación existentes |
| Colección | `campaign_collection_service.py` | Copias, sobres, tablas selladas y monedas gratuitas ya tienen lógica servidor |
| Contenido | `frontend/components/campaign/story.ts`, `types.ts`, `frontend/public/campaign-v3/` | Reutilizar narrativa y arte; separar datos de TypeScript |
| Android actual | `twa/twa-manifest.json`, `twa/README.md` | Scaffold TWA; no evidencia aquí de APK final o publicación. `fingerprints` está vacío |
| PWA | `frontend/app/manifest.ts`, `frontend/public/sw.js` | Caché parcial; no demuestra campaña jugable sin conexión |
| Pruebas | `backend/tests/unit/test_campaign_*.py` | Base para invariantes; los resultados documentados de otras fechas deben volver a verificarse |

Los documentos normativos son `ADR-001-NON_GAMBLING_PRODUCT_MODEL.md` y `IMPLEMENTATION_STATUS_2026-07-15.md`. Los detalles recientes de campaña se contrastaron con código y `CAMPAIGN_MODE_V1.md`; las cifras antiguas de pruebas no se presentan como resultados actuales.

Las herramientas fog no están disponibles en esta sesión. El plan se fundamenta en lecturas directas; antes de implementar se debe restablecer el protocolo fog del proyecto si está disponible, inspeccionar e impactar los símbolos afectados y registrar las decisiones. No se declara realizado el bootstrap del grafo.

## 3. Alcance del primer cliente completo

### Incluido

- Correo OTP y Google con Supabase, cierre de sesión y recuperación de acceso.
- Perfil, aceptación de documentos y bandas de edad admitidas por el servidor.
- Conservar la restricción actual de campaña para `under_13` y las versiones aceptadas de términos/privacidad; no ampliar acceso por cambiar de plataforma.
- Onboarding: apariencia del huevo gratuito, nombre del Axolotito, tabla y práctica guiada.
- Mapa de 12 niveles y cuatro regiones, narrativa y estados bloqueado/disponible/completado.
- Equipo: Axolotito, tablas, ayudas, ritmo normal/cómodo, asistencia y favorito.
- Partida completa: una a cuatro tablas propias admitidas, rivales, fases, figuras, ayudas, pausa, continuar, abandono y resultado.
- Colección de 54 identidades canónicas, copias y ediciones, sobres gratuitos, monedas de campaña, construcción/desmontaje de tablas, equipo y estadísticas existentes.
- Hoy: reto diario, misiones, racha/recuperación, progreso semanal, calendario, ecos e invitaciones, manteniendo revisión antifraude servidor.
- Cosméticos existentes, preferencias de sonido/voz/háptica/movimiento/texto, cuenta y soporte.
- Android nativo; ejecutable de escritorio como herramienta de desarrollo y QA.

### Fuera del primer lanzamiento

- Reescritura de FastAPI, PostgreSQL o las reglas en Godot.
- Nuevos modos, multiplayer público, cambios de balance o una campaña más larga.
- Compra de monedas, sobres pagados, premios con valor, cashout, jackpot, P2P, staking, NFT comercial o checkout legacy.
- Juego de campaña offline con progreso sincronizable. Puede diseñarse después una práctica local separada, sin otorgar progreso servidor.
- Migración del administrador a Godot, iOS y reemplazo inmediato de la web por una exportación Godot.
- Canje físico o premios físicos derivados de jugar. Existe `/physical/eligibility` en el código; su presencia no autoriza portarlo. Su relación con el baseline sin recompensas de valor debe revisarse por separado.

`PRODUCT_MODE=non_gambling` permanece vigente. Las monedas de campaña son gratuitas, no comprables ni transferibles; no son AXF/FRJ comercial. Las animaciones de sobres representan resultados ya registrados por el servidor.

## 4. Arquitectura y responsabilidades

```mermaid
flowchart LR
    W[Web Next.js] -->|HTTPS + bearer| A[FastAPI: campaña y políticas]
    G[Godot Android] -->|HTTPS + bearer| A
    W --> S[Supabase Auth]
    G --> S
    A -->|Verificación JWT e identidad| S
    A --> D[PostgreSQL: partidas y progreso]
    C[Contenido versionado] --> W
    C --> G
```

| Responsabilidad | Autoridad |
|---|---|
| Autenticación y sesiones de acceso | Supabase; FastAPI verifica JWT y resuelve identidad interna |
| Mazo, cartas cantadas, marcas, rival, fases, resultado | FastAPI/PostgreSQL |
| Recompensas gratuitas, sobres, copias, monedas y desbloqueos | FastAPI/PostgreSQL |
| Animación, audio, entrada, navegación y respuesta táctil | Godot |
| Favorito y preferencias locales | Cliente, aisladas por cuenta; equipo persistente usa la API existente |
| Narrativa, referencias de arte y traducciones | Datos versionados compartidos, sin reglas privadas |
| Política y restricciones de cuenta | Backend; cliente representa sus decisiones |

El cliente nunca recibe el orden futuro del mazo, genera resultados de sobres ni declara una victoria autoritativa. Un toque puede animarse inmediatamente como pendiente; solo la respuesta servidor lo convierte en marca confirmada.

### Tecnología propuesta

- Godot 4 estable, GDScript con tipado, escenas 2D y nodos Control para interfaz.
- Renderer Compatibility como primera opción para Android amplio y posible exportación web futura. Evaluar Mobile solo si una necesidad y una medición lo justifican.
- Fijar versión exacta de motor, export templates, JDK, SDK y plugins en fase 0; no actualizar automáticamente durante una release.
- REST sobre HTTPS mediante un adaptador `HTTPRequest`. Mantener el protocolo actual en el primer corte.
- Puente Android mínimo para almacenamiento protegido, deep links y funciones nativas cuando el motor no cubra lo necesario. Evaluar plugins mantenidos antes de escribir uno; revisar código/licencia y fijar versiones.
- No incorporar C# en este cliente: conservar la opción de exportación web de Godot 4, actualmente sin soporte de proyectos C#.

### Estructura propuesta del repositorio

```text
godot-client/
  project.godot
  export_presets.cfg             # configuración sin secretos
  scenes/{boot,auth,onboarding,map,team,match,collection,today,settings}/
  scripts/{core,network,auth,models,presentation,platform}/
  assets/{characters,regions,cards,ui,audio,fonts}/
  data/                         # contenido generado, con versión
  addons/                       # dependencias revisadas y fijadas
  tests/{unit,contracts,scenarios}/
shared/campaign-content/        # narrativa y referencias públicas, fuente común propuesta
tools/godot/                   # validación, generación y builds
docs/                          # contratos, QA y operación
```

La estructura es propuesta, no existe aún. Añadir exclusiones de `.godot/`, builds, cachés Gradle y keystores cuando se cree. Preservar los archivos actuales del usuario; implementar en rama `codex/` y checkout aislado conforme a las reglas del proyecto. Este plan no realiza commit ni merge.

### Módulos del cliente

| Módulo | Función |
|---|---|
| AppRouter | Navegación, retorno Android, diálogos, rutas de recuperación |
| AuthSession | OTP/OAuth, refresh único, aislamiento de cuenta y cierre |
| SecureStore / PlatformBridge | Keystore Android, callback de acceso y funciones nativas |
| ApiClient | HTTPS, timeouts, errores, cola limitada y reintentos por contrato |
| CampaignRepository | Bootstrap, colección, equipo, Hoy y soporte |
| MatchSession | Polling, controller_id, secuencia de respuestas, acciones pendientes y reconciliación |
| ContentCatalog / AssetCache | Identidades, narrativa, resolución de recursos y carga por región |
| AudioDirector | Música/voz/efectos, mezcla, prioridades y pausa |
| AccessibilitySettings | Tamaño de texto, contraste, símbolos, movimiento, ritmo y controles |
| Diagnostics | Métricas y reportes sin tokens, correo ni mazo privado |

Mantener pocos autoloads con responsabilidades claras. Las escenas consumen modelos y señales; no repiten llamadas HTTP ni reglas por pantalla.

## 5. Contratos de integración

Base existente: `/api/v1`. Las rutas de esta tabla son relativas a esa base. Confirmar el montaje y publicar un contrato congelado con ejemplos saneados en fase 0.

| Función | Ruta actual | Uso en Godot |
|---|---|---|
| Política pública | `GET /product/policy` | Leer restricciones; fallo cerrado para acciones restringidas |
| Estado de campaña | `GET /campaign` | Referencia de progresión cuando corresponda |
| Inicio/reparación | `POST /campaign-journey/bootstrap` | Recuperar usuario, starter y estado; no sustituir por creación local |
| Perfil y onboarding | `PATCH /campaign-journey/profile`, `POST /campaign-journey/onboarding` | Conservar validaciones y pasos persistentes |
| Iniciar partida | `POST /campaign/sessions` | request_id estable, controller_id y equipo validado |
| Consultar partida | `GET /campaign/sessions/{id}?controller_id=…` | Snapshot y heartbeat; tiene efectos servidor |
| Actuar | `POST /campaign/sessions/{id}/actions` | mark, claim, pause, resume, abandon, powerup, takeover, continue |
| Rival | `GET /campaign/sessions/{id}/rival` | Detalle bajo demanda; no descargarlo en cada poll |
| Recuperación excepcional | `POST /campaign/sessions/{id}/discard` | Sesión obsoleta/atascada, con explicación; no como abandono normal |
| Colección actual | `GET /campaign-journey/collection-v2` | Copias, sobres, monedas, tablas; incluye reparación/backfill previo |
| Colección/tabla anterior | `GET /campaign-journey/collection`, `POST /campaign-journey/boards` | Compatibilidad: decidir uso tras inventario, sin dos flujos competidores |
| Abrir sobre | `POST /campaign-journey/packs/{grant_id}/open` | Resultado persistido antes de la ceremonia |
| Obtener sobre con monedas gratuitas | `POST /campaign-journey/packs/buy/base` | request_id; sin pago real |
| Crear tabla sellada | `POST /campaign-journey/sealed-boards` | 16 IDs de copias válidas, request_id |
| Desmontar y estadísticas | `POST /campaign-journey/sealed-boards/{id}/dismantle`, `GET …/{id}/stats` | Confirmación y refresco de colección |
| Equipo | `PUT /campaign-journey/loadout` | IDs de assets sellados; no confundir con IDs numéricos de partida |
| Temporadas | `GET /campaign-journey/seasons` | Mostrar solo contenido admitido y existente |
| Hoy | `GET /campaign-journey/today` | Datos servidor y fecha de Ciudad de México |
| Actividad diaria | `POST /campaign-journey/recover-streak`, `…/referrals` | No conceder hitos localmente |
| Cosméticos y narrativa | `POST /campaign-journey/cosmetic`, `…/story-scenes/{id}/seen` | Persistir selección/avance narrativo |
| Soporte | `POST /campaign-journey/support` | Evitar envíos duplicados ante timeout |
| Puente de cuenta anterior | `POST /campaign-auth/link-legacy` | Recuperación web aislada, con pruebas de ambas identidades |

No llamar `/campaign/attempts`: responde 410. No empaquetar `/campaign-journey/dev/reset` ni `X-Dev-User` en release.

### Compatibilidad y datos

- Separar `campaign_version` (reglas/contenido) de versión de API y versión de aplicación.
- Capturar contratos de `Bootstrap`, `LiveSession`, colección y errores desde código/fixtures. Las respuestas actuales de varias rutas son diccionarios; OpenAPI por sí solo puede no documentar todo el payload.
- Proponer modelos de respuesta o esquema JSON y fixtures de compatibilidad. No generar el cliente suponiendo que los tipos TypeScript son toda la verdad.
- Preservar UUID/IDs de copias como strings. Distinguir identidad canónica, carta del catálogo, copia, asset de tabla y tabla numérica de partida. Definir límites numéricos seguros al decodificar JSON.
- Admitir campos adicionales, validar campos obligatorios y recuperar valores opcionales conocidos; versiones incompatibles deben mostrar actualización requerida y conservar datos servidor.
- API y recursos configurables por entorno; HTTPS en producción. El APK nunca contiene service-role de Supabase, claves privadas, contraseñas de DB ni secretos de firma.
- Normalizar `image_url` absoluta/relativa contra una base de recursos declarada; no suponer que la raíz web y la API son el mismo host. Resolver ausencia/red lenta con fallback y validar integridad de assets empaquetados.
- Definir versión mínima compatible y modo mantenimiento con un cambio aditivo si el backend no los expone. Durante rollout soportar la web y al menos la versión Godot anterior acordada.

### Polling, reloj y suspensión

1. Mantener inicialmente aproximadamente un poll por segundo con la partida en primer plano. Una sola consulta de sesión en vuelo; no usar temporizadores que acumulen solicitudes.
2. El GET de sesión del controlador actual avanza estado y registra actividad: no cachearlo, precargarlo ni mantenerlo en background. El servidor limita el avance por una gracia de 12 segundos; ciertos estados de resolución tienen tratamiento distinto. Probarlos expresamente.
3. Poll y acciones de partida se coordinan en una cola ordenada. Descartar respuestas de una cuenta/sesión/generación anterior y no permitir que un poll viejo sobrescriba una acción reciente.
4. Usar `server_time`/`deadline` para presentación; el reloj local no decide turnos, derrotas o recompensas. No anticipar cartas futuras.
5. Al ir a segundo plano, intentar pausa y detener polls/audio. La pausa es best effort: cierre forzado o pérdida de red se resuelven consultando el estado real al volver.
6. Al recuperar foco: renovar acceso si hace falta, consultar sesión y presentar continuar/reanudar. No reanudar automáticamente una partida que quedó pausada o cambió de controlador.
7. Cada instalación dispone de un controller_id aleatorio persistente; `takeover` requiere una acción visible del jugador. Reinstalación o borrado de datos crea otro controlador.
8. No añadir WebSockets en la migración inicial. Si carga/latencia justifican hacerlo, introducir después protocolo servidor, revisión monotónica y heartbeat explícito con fallback REST; no sustituir silenciosamente el GET actual.

### Reintentos y estados inciertos

- Construir una matriz por endpoint: deduplicado por request_id, por recurso, por estado deseado o sin garantía demostrada.
- Para creación de partida/acciones/sobres con monedas/tablas/equipo, conservar el mismo request_id y payload al reintentar una operación. No crear un UUID nuevo por cada intento de red.
- La apertura de un mismo grant devuelve sus copias ya registradas: repetir la animación no debe abrir otro sobre.
- Ante timeout de una mutación sin deduplicación comprobada, consultar estado antes de ofrecer repetir; nunca reintentar todos los POST de forma genérica. Si no se puede reconciliar, implementar protección servidor antes de habilitar reintento automático.
- Usar backoff acotado con jitter para recuperación; no alargar automáticamente el intervalo de una partida activa sin considerar los 12 segundos. Tras perder conexión mostrar recuperación y respetar la pausa servidor.
- Un 401 permite un único ciclo coordinado de renovación y un reintento seguro; un 409 requiere reconciliar/conflicto, un 422 corregir entrada, un 429 respetar espera. Los errores no se renderizan como objetos crudos.
- No mantener una cola offline de marcas, ayudas, claim o compras con monedas. Tras reconnect esas acciones pueden pertenecer a una fase ya terminada.

## 6. Acceso y conservación de cuentas

Primer corte: correo OTP con entrada del código. Antes de declarar la autenticación completa, añadir Google mediante navegador del sistema y retorno a la app, preferiblemente con App Links verificados.

El adaptador Supabase debe implementar solicitud/verificación OTP, lectura de usuario, renovación, cierre y OAuth según el contrato vigente. No depende del SDK React. Si se usa PKCE, conservar el verificador de forma protegida y validar el callback/estado del flujo; no incrustar el login de Google en un WebView.

Guardar refresh token usando almacenamiento Android protegido por Keystore; access token en memoria cuando sea posible. `user://` y una clave hardcodeada no constituyen almacenamiento seguro. Concurrencia de refresh, rotación, callback duplicado, reinicio a mitad del login y token revocado son pruebas obligatorias.

Supabase sigue siendo la identidad; FastAPI verifica firma/issuer/audience y resuelve `AuthIdentity`. Nunca fusionar inventarios por coincidencia de correo. El puente Privy permanece en web hasta existir una necesidad explícita de portarlo; el cliente ofrece acceso a recuperación antes de bootstrap cuando corresponda.

Al cambiar de cuenta: cancelar requests, vaciar modelos de usuario, acciones pendientes, caché privada, favoritos y reportes en cola. Los recursos públicos pueden permanecer cacheados. Confirmar identidad antes de pintar colección y resultados.

Los favoritos guardados en localStorage de la web no aparecen automáticamente en Godot. Recuperar equipo persistido y ofrecer configurar un favorito nativo. Si después se desea sincronización de preferencias, añadir una API explícita.

## 7. Diseño visual, arte y sonido

### Dirección

2D con profundidad: fondos por capas, personajes con poses/animación ligera y UI de juego. Cámara y partículas ambientan las regiones, sin tapar cartas ni indicadores. El tablero es el centro de atención.

Retrato como orientación inicial, respetando áreas seguras, teclado, gestos Android y pantallas anchas. Probar una tabla y cuatro tablas: usar foco/paginación e indicadores para evitar reducir las 16 casillas a un tamaño ilegible. El cambio de tabla debe dejar visibles la carta actual y la situación del duelo.

### Producción mínima de recursos

| Recurso | Primer nivel de prueba | Cliente completo |
|---|---|---|
| Regiones | Manantial por capas | Cuatro regiones, transición y estados |
| Guardianes | Nube con reposo/atención/reacción | Seis guardianes existentes con estados reutilizables |
| Axolotito | Reposo, acierto, peligro y celebración | Variantes admitidas y animación consistente |
| Cartas | Catálogo necesario y fallback probado | 54 identidades verificadas, copies/editions representadas |
| Mesa y UI | Tablero, carta cantada, figura, ayuda, pausa, resultado | Equipo, colección, Hoy, onboarding y ajustes |
| Audio | Acierto/error/llamada/peligro/resultado, voz básica | Música por región y narración de llamadas aprobada |

Reutilizar WebP/ilustraciones existentes donde sean adecuadas. Un atlas de expresiones no equivale a un personaje riggeado: registrar qué requiere recorte, capas, nuevas poses o ilustración. Conservar personajes aislados en las cartas y escenarios en mapas/escenas.

Extraer narrativa y referencias de arte de `story.ts` a datos compartidos versionados. Crear un catálogo público con identidad, asset_key, nombres y referencias; separar de los decks, tiradas y balance privados. Validar unicidad de 54 identidades, IDs de escenas y rutas antes de cada build. La web consume la misma fuente o archivos generados para evitar dos narrativas divergentes.

Empaquetar UI, fallback, arte esencial y recursos del primer recorrido. Cargar regiones/álbumes bajo demanda cuando tenga sentido. Antes de añadir CDN/versionado remoto, medir el tamaño del build; no construir un sistema de descargas complejo para pocos megabytes.

Texturas al tamaño de uso, atlas medidos y cargas fuera del frame interactivo. No precargar todas las regiones o todas las variantes a resolución máxima. Liberar recursos de escenas cerradas y verificar consumo tras navegar repetidamente.

Audio mediante buses separados: música, efectos y voz. Priorizar carta cantada/avisos, evitar voces superpuestas y permitir controles independientes. Para consistencia se prefieren grabaciones autorizadas de las 54 cartas; TTS Android puede ser alternativa tras comprobar idioma, disponibilidad y plugins. Siempre mostrar texto equivalente.

Registrar autoría/licencias de ilustraciones, tipografías, música, voz y plugins. El baseline gratuito no concede derechos sobre música de terceros.

### Accesibilidad

Conservar ritmo cómodo, contraste, tamaño de texto y movimiento reducido. Diferenciar familias por símbolo/texto además de color; ofrecer efectos/háptica desactivables. Probar foco y teclado en escritorio, objetivos táctiles equivalentes a al menos 48 dp como objetivo inicial, lectores de pantalla en el build Android y que el contenido no quede recortado al ampliar texto. Si la integración de accesibilidad del motor/plugin no cubre el flujo esencial, resolverla antes de sustituir la vía web accesible.

## 8. Adaptaciones del backend

### Necesarias para la migración, sujetas a comprobar cobertura existente

1. Congelar/documentar payloads, errores, IDs y garantías de reintento de las rutas usadas.
2. Comprobar headers y proxy: respuestas privadas y GET de sesión no cacheables; ninguna optimización de red debe suprimir el heartbeat servidor.
3. Validar acceso móvil usando las mismas identidades y reglas actuales; añadir configuración de callbacks Supabase/App Links sin cambiar la autoridad de cuenta.
4. Añadir tests de compatibilidad y completar deduplicación/reconciliación solo donde falte para el recorrido Godot.
   En particular, `buy_base_pack` consulta el grant antes de bloquear la cuenta de monedas: verificar solicitudes simultáneas del mismo request_id en PostgreSQL y resolver cualquier carrera antes de prometer reintentos concurrentes seguros.
5. Extraer contenido público compartido y estabilizar cómo bootstrap identifica catálogo, versión y recursos. No duplicar constantes privadas en el cliente.
6. Definir compatibilidad mínima y mantenimiento por un contrato aditivo; instrumentar client_version/canal si se necesita para rollout.
7. Medir carga de polling/transacciones y consumo de bootstrap/colección con ambos clientes; optimizar consultas solo ante evidencia.
8. Verificar el flujo real de eliminación de cuenta, privacidad y soporte requerido para distribución; el código actual muestra solicitud mediante soporte, no demuestra un proceso completado.

No hace falta migrar base de datos ni resetear cuentas para cambiar el cliente. Una adaptación aditiva puede necesitar migración Alembic concreta; debe probarse upgrade, convivencia y restauración antes de release.

### Posteriores u opcionales

WebSockets, revisión monotónica servidor, sincronización de preferencias, práctica offline, descarga remota por regiones, nuevas animaciones avanzadas y exportación web Godot. Cada una tiene su propio criterio de necesidad y presupuesto.

## 9. Fases, entregables y criterios de salida

Estimación inicial para una persona técnica dedicada, con apoyo de dirección/arte y acceso a dispositivos: 10–16 semanas de trabajo base; reservar 12–20 semanas de calendario ante arte faltante, autenticación nativa y distribución. No es una fecha prometida. La fase 0 y la prueba Android recalibran el resto. Dos personas pueden paralelizar arte y pantallas, pero las dependencias de API/acceso no desaparecen.

| Fase | Duración orientativa | Entregable | Condición para avanzar |
|---|---|---|---|
| 0. Base reproducible | 3–5 días | Inventario de pantallas, snapshot de contratos, contenido, toolchain y medición web | Revisión preservada, dispositivos definidos, contratos y alcance aprobables |
| 1. Nivel Android real | 10–15 días | APK con OTP, bootstrap, nivel 1, partida, resultado, pausa/reconexión y diagnóstico | Cuenta real y backend real de staging; invariantes conservados; comparación en Android |
| 2. Acceso y onboarding completos | 5–8 días | Google, almacenamiento protegido, ciclo de sesión, perfil y recorrido inicial | Reinstalación/login recuperan cuenta; cambio de usuario y callback seguros |
| 3. Campaña y equipo | 10–15 días | 12 niveles, mapa, guardianes, narrativa, equipo/ayudas y estados de partida | Todos los niveles y estados navegables; progreso equivalente en web/Godot |
| 4. Colección y Hoy | 10–15 días | Sobres/copies, monedas, tablas, reto diario, actividades, invitaciones, cuenta/soporte | Reintentos y doble dispositivo no duplican resultados ni consumos |
| 5. Calidad y distribución | 10–15 días | Arte/audio final del alcance, accesibilidad, rendimiento, AAB y runbook | Gates de QA, release y reversión cumplidos en dispositivos físicos |

### Corte de fase 1

Debe ser un recorrido vertical completo, no una maqueta: acceso OTP → bootstrap de una cuenta → entrada al nivel → carta cantada y marca → duelo → victoria/derrota → resultado guardado → regreso al mapa. Incluir interrupción y recuperación; apertura de un sobre real si ya existe uno otorgado para esa cuenta, sin grants artificiales de producción.

El primer nivel puede usar arte existente y animación mínima. Incluir una prueba temprana de TalkBack en login y tablero, foco y anuncios de carta/estado: descubrir en esta fase si hace falta un puente nativo. Validar también cuenta Privy previa → recuperación web → vínculo Supabase → bootstrap Godot con el mismo progreso, antes de evaluar preservación usando solo cuentas nuevas.

La decisión de continuar se basa en mejor respuesta audiovisual y viabilidad Android, con desempeño igual o mejor que el presupuesto acordado. Si no cumple, ajustar recursos/rendering y repetir ese corte antes de ampliar pantallas.

### Ruta crítica

Baseline reproducible → API/Auth → ciclo de partida → dispositivo físico → pantallas de campaña → colección y reintentos → compatibilidad web → QA y AAB. Arte/audio puede avanzar en paralelo después de definir proporciones y estados del primer corte.

### Recursos y control del presupuesto

Reservar aproximadamente 48–73 jornadas técnicas base según las fases anteriores, más contingencia de 20–30% y producción de arte/voz estimada tras MIG-05. La cifra no incluye tiempos externos de revisión de tienda. Dirección de producto decide la presentación y priorización; la implementación necesita responsable cliente, apoyo backend y QA/operación identificados aunque una persona cubra varios roles.

El presupuesto monetario se calcula después del primer corte: jornadas por rol × tarifa acordada + recursos/licencias + dispositivos faltantes + servicios de distribución/diagnóstico. No atribuir a Godot un ahorro económico sin considerar mantener dos clientes durante la convivencia. Al finalizar cada fase actualizar esfuerzo restante, fallos abiertos y recursos faltantes.

Mantener, simplificar o detener ampliación: si el corte Android no respeta cuentas/reglas, no puede recuperarse o excede los presupuestos acordados sin una corrección concreta, no pasar a las 12 pantallas/niveles. Si cumple y aporta respuesta audiovisual valorada por pruebas de usuario, avanzar. No retirar la web hasta completar QA y una ventana de estabilidad definida con datos de beta.

## 10. Backlog ejecutable

Roles: G = cliente Godot; B = backend; A = arte/audio/UX; Q = QA; O = operación/distribución. Una persona puede asumir varios roles. IDs son propuestas de tareas; no se crean ni mueven tarjetas del taskboard automáticamente.

| ID | Fase / responsable | Trabajo | Depende de | Evidencia de aceptación |
|---|---|---|---|---|
| MIG-01 | 0 / O | Preservar cambios actuales y fijar revisión base de desarrollo | — | Lista de cambios y checkout reproducible sin pérdida |
| MIG-02 | 0 / B+Q | Contratos y fixtures de bootstrap/sesión/colección/Hoy/errores | 01 | Ejemplos saneados y matriz de IDs/reintentos |
| MIG-03 | 0 / Q | Inventario de recorridos y baseline web en Android | 01 | Dispositivos, build, red, métricas y videos comparables |
| MIG-04 | 0 / G+O | Fijar motor/templates/JDK/SDK, plugins y paquete de staging | 01 | Build vacío reproducible instalado en dispositivo |
| MIG-05 | 0 / A | Auditar recursos, narrativa, licencias y faltantes | 01 | Catálogo de 54 identidades y presupuesto de producción |
| MIG-06 | 1 / G | Shell, navegación, áreas seguras y estados de carga/error | 04 | Inicio y retorno Android sin bloqueos |
| MIG-07 | 1 / G+B | ApiClient y decodificación de modelos | 02,06 | Fixtures y errores consumidos con IDs intactos |
| MIG-08 | 1 / G+B | OTP y almacenamiento protegido mínimo | 04,07 | Acceso real, refresh y logout sin secretos en logs |
| MIG-09 | 1 / G+B | Bootstrap y recuperación de cuenta/partida, incluido puente legacy web previo | 08 | Starter no duplicado; cuenta Privy→Supabase conserva progreso en Godot |
| MIG-10 | 1 / G | MatchSession: polls, cola, controller y reconciliación | 07,09 | Respuestas tardías y takeover controlados |
| MIG-11 | 1 / G+A | Mesa, cartas, figura, ayudas, rival y resultado | 05,10 | Nivel 1 completo, UI pendiente/confirmada distinguible |
| MIG-12 | 1 / Q | Red, suspensión, dos clientes, comparación y TalkBack temprano | 11 | Reporte de decisión; login/tablero con foco y anuncios accesibles |
| MIG-13 | 2 / G+O | Google, callback y configuración de enlaces | 08,12 | Retorno correcto con app cerrada/abierta y callback repetido |
| MIG-14 | 2 / G+B | Perfil, términos, huevo, nombre, tabla y práctica | 09,12 | Onboarding retomable desde cada paso |
| MIG-15 | 2 / G+Q | Cambio de cuenta, refresh concurrente y recuperación legacy web | 13,14 | Ningún dato/reward de cuenta A visible en B |
| MIG-16 | 3 / B+G | Datos compartidos de narrativa/arte y generación para ambos clientes | 02,05,12 | IDs y versiones coinciden; no hay mazo privado |
| MIG-17 | 3 / G+A | Mapa cuatro regiones y escenas narrativas | 14,16 | Desbloqueos y retorno de partida consistentes |
| MIG-18 | 3 / G | Equipo, favorito, ritmo, ayudas y cuatro tablas | 10,16 | Selecciones inválidas se reparan sin iniciar partida errónea |
| MIG-19 | 3 / G | Todos los estados y patrones de 12 niveles | 11,18 | Active/phase/paused/enemy_buenas/finished representados |
| MIG-20 | 3 / A+G | Guardianes y Axolotito: reacciones reutilizables | 05,17,19 | Reacciones informan sin ocultar tablero |
| MIG-21 | 4 / G+B | Colección/copies/ediciones y ceremonia de sobres | 07,16,19 | Resultado servidor, duplicados/seriales y recuperación correctos |
| MIG-22 | 4 / G+B | Monedas gratuitas, tablas selladas, desmontaje y equipo | 02,21 | No doble consumo; copia bloqueada no reutilizable |
| MIG-23 | 4 / G | Hoy, reto diario, misiones, racha, calendario y ecos | 19 | Día México y grants servidor conservados |
| MIG-24 | 4 / G+B | Invitación/cosmético/cuenta/soporte y enlaces web | 15,23 | Antifraude no eludido; reportes sin duplicación silenciosa |
| MIG-25 | 5 / A+G | Audio, recursos finales y carga/liberación | 20,21 | Voz legible, sin superposición; memoria estable |
| MIG-26 | 5 / G+Q | Accesibilidad y preferencias | 18,24,25 | Texto, contraste, reduced motion y lector físico verificados |
| MIG-27 | 5 / B+Q | Carga backend y compatibilidad con web y versión anterior | 19,22,24 | Heartbeat/cuentas/recompensas válidos bajo carga acordada |
| MIG-28 | 5 / G+Q | Matriz Android completa y sesión de 30 minutos | 25,26,27 | Informe por dispositivo sin P0/P1 abiertos |
| MIG-29 | 5 / O | CI, firmas, APK/AAB, privacidad y eliminación de cuenta | 04,15,24 | Artefacto release reproducible y documentación de distribución |
| MIG-30 | 5 / O+Q | Rollout gradual y ensayo de reversión | 28,29 | Usuarios conservan progreso; build correctivo con versionCode superior |

## 11. Pruebas y presupuestos de rendimiento

Los valores siguientes son objetivos iniciales de ingeniería, no resultados observados. Elegir en fase 0 tres teléfonos físicos: uno de entrada (aprox. 3–4 GB RAM), uno medio (6 GB) y uno reciente; documentar modelo, Android, resolución, renderer y temperatura ambiente. Incluir teléfono alargado y áreas de recorte/gestos. Emulador sirve para recorridos, no para validar batería o rendimiento gráfico.

| Medida | Objetivo inicial / método |
|---|---|
| Fluidez | 60 FPS en gama media; modo estable a 30 FPS en entrada si es necesario. Reportar p95/p99 de tiempo de frame |
| Respuesta visual al toque | p95 menor de 100 ms para feedback local; confirmación servidor medida por separado |
| Inicio | Pantalla inicial útil en menos de 3 s y mapa interactivo en menos de 8 s bajo red de prueba definida; separar login/descargas |
| Memoria | Presupuesto inicial menor de 300 MB PSS para partida en teléfono de entrada; registrar picos y crecimiento tras 10 ciclos de navegación |
| Descarga | Objetivo inicial de descarga base menor de 100 MB; medir tamaño instalado por separado. Revisar antes de producir arte final |
| Sesión larga | 30 min con mapa/partida/colección, sin cierre, bloqueo ni crecimiento sostenido de memoria |
| Batería/temperatura | Comparación con web en el mismo teléfono, brillo/red/duración/carga visual; ninguna afirmación de ahorro sin medición repetida |
| API | Sin polls superpuestos; carga = jugadores activos × ~1 request/s más acciones; validar capacidad según concurrencia objetivo real |

Redes de prueba: buena Wi-Fi, datos móviles, latencia alta, pérdida intermitente, modo avión y cambio Wi-Fi/datos. Definir perfiles reproducibles; observar RTT, pérdida y volumen transferido. Comparar la web actual en navegador Android; comparar TWA solo si se dispone de build verificable.

### Matriz de QA funcional

| Grupo | Casos mínimos |
|---|---|
| Auth | OTP válido/incorrecto/expirado/rate limit; Google cancelado/duplicado; refresh concurrente; revocación; logout sin red; cambio de cuenta |
| Onboarding | Cierre/reintento en cada paso, starter existente/incompleto, dos solicitudes concurrentes, banda de edad desconocida |
| Partida | Todos los patrones, 1–4 tablas, ritmo, ayuda, auto-mark/asistencia y stars; marca inválida; claim; resolución de rival; replay |
| Tiempo/conexión | Poll más rápido no acelera mazo; corte antes/después de 12 s; suspensión/reanudación en cada status; reloj local alterado |
| Control | Web+Godot simultáneos, takeover explícito, controlador antiguo rechazado, reinstalación, sesión obsoleta/discard |
| Idempotencia | Timeout después de commit, doble toque, mismo request_id con mismo payload, conflicto de payload y respuestas fuera de orden |
| Colección | Abrir sobre dos veces, cierre a mitad de animación, nuevo/duplicado dentro del mismo sobre, monedas insuficientes, serial/copia/identidad |
| Tablas | 16 copias, repetición indebida, copies bloqueadas, desmontaje/reintento, equipo con tabla eliminada y estadísticas |
| Hoy | Cambio de día México, reto común, recompensas una vez, recuperación de racha, referido pendiente/rechazado/aprobado |
| Presentación | Texto grande, símbolos, voz/sonido/movimiento apagados, teclado, lector Android, áreas seguras y varias proporciones |
| Política | Release sin dev-auth/reset ni acciones económicas; recursos y requests no contienen tokens, mazo futuro o claves secretas |

### Automatización y evidencia

- Reejecutar pytest focal de campaña/auth/journey/sessions/balance y añadir integración PostgreSQL para concurrencia real, no confiar solo en SQLite.
- Tests de modelos y reconciliación GDScript en headless con fixtures; simular tiempo y respuestas controladas.
- Smoke de las rutas web afectadas por extracción de contenido y API; Playwright conserva su papel para la web.
- Validar IDs, rutas de recursos, importación Godot y exportación en CI.
- Automatización Android para recorridos esenciales cuando resulte estable; conservar pruebas físicas manuales de audio, accesibilidad, batería y suspensión.
- Cada reporte incluye revisión, engine/build, device/OS, entorno, red, pasos y resultado. Las capturas de un mock no prueban integración real.

## 12. Build, distribución, coexistencia y reversión

### Build reproducible

Separar development, staging y production. Staging usa paquete distinto para poder convivir con la app final, API de staging y datos de prueba aislados. Release no admite HTTP inseguro ni acceso local simulado.

Pipeline: validar contenido → tests cliente/backend pertinentes → importar recursos → exportar APK de QA y AAB release → verificar firmas/paquete/permisos → conservar checksum, revisión y versiones → instalar en dispositivo → smoke contra backend de staging. Los comandos y rutas se fijan una vez disponible el toolchain; no se inventa ahora un pipeline existente.

Activar INTERNET en export Android; pedir solo permisos necesarios. Gradle/build personalizado puede ser necesario por AAB, plugins y enlaces. Firmas fuera del repo, secretos inyectados por entorno seguro y respaldo del keystore. No guardar contraseñas en `export_presets.cfg` ni logs.

### Identidad Android y distribución

El scaffold actual propone `to.axolot.app`. Antes de usarlo verificar si existe una app publicada, Play App Signing, certificado y versionCode real. Si existe, el cliente Godot debe ser actualización compatible del mismo paquete con firma y versionCode adecuados; si no, definir la identidad definitiva. Que el repo no contenga APK no demuestra que no haya una publicación externa.

APK para instalación/pruebas; AAB para el canal Play cuando se publique. Verificar requisitos vigentes de target SDK, bibliotecas nativas y compatibilidad de páginas de memoria, firma, pruebas del tipo de cuenta, Data Safety, privacidad/eliminación y ficha de tienda en el momento de release. No asumir vigentes las instrucciones antiguas del README TWA.

### Coexistencia y rollout

1. Staging con cuentas conocidas, mismas reglas que producción y sin datos/secretos productivos copiados indiscriminadamente.
2. APK interna después del corte vertical; aún no sustituye la web.
3. Beta del cliente completo con usuarios controlados y telemetría mínima consentida cuando corresponda.
4. Release gradual por canal/cohortes; verificar API y build instalado, no solo export exit code.
5. Web permanece como acceso/recuperación durante el periodo de compatibilidad acordado. No retirar rutas antiguas mientras existan clientes instalados soportados.

Eventos útiles: login outcome, bootstrap, inicio/fin de partida, latencia de acción, error de reconciliación, suspensión/recovery, frame hitch y crash. Usar correlación mínima y retention definida; nunca tokens, correo, texto privado de soporte ni mazo futuro. No incorporar SDK de analítica pesada sin necesidad.

### Reversión

- Cambios backend aditivos y compatibles; evitar migraciones destructivas durante la transición.
- Ante problema del cliente: detener rollout, ofrecer continuar en web, mantener cuentas/progreso y publicar build corregido. Play no permite una reversión normal instalando un versionCode inferior: usar una nueva versión superior con código conocido.
- La web no puede abrirse automáticamente como TWA dentro del mismo APK Godot sin una integración prevista. La recuperación inicial puede abrir el navegador del sistema con login normal.
- Si falla una adaptación backend: restaurar release compatible. Restauración de DB solo ante incidente de datos, siguiendo backups/PITR probado; no rebobinar progreso de todos para deshacer una interfaz.
- Ensayar actualización TWA→Godot si hay instalación previa, incluyendo nuevo acceso, enlaces y preservación de progreso servidor. La sesión browser no se transfiere automáticamente al almacenamiento nativo.

## 13. Riesgos y decisiones pendientes

| Riesgo | Tratamiento |
|---|---|
| Migrar sobre trabajo sin revisión fija | Preservar y congelar baseline en fase 0; no sobrescribir cambios existentes |
| OAuth/refresh/almacenamiento nativo tarda más | OTP en primer corte; Google y SecureStore como ruta crítica, plugin/puente evaluado temprano |
| Visual más complejo consume más que web | 2D, recursos con presupuesto, comparación en entrada y calidad ajustable |
| Polling con efectos se trata como caché | Contrato explícito, no-cache, ciclo de vida Android y tests de heartbeat |
| Duplicación por reintentos | Matriz por operación, IDs estables, consulta de reconciliación y protección servidor donde falte |
| Dos clientes divergen en contenido | Fuente compartida y fixtures de versión; web prueba de referencia |
| Portar legacy o premio físico por inercia | Inventario allowlist del alcance y revisión normativa antes de agregar una superficie |
| Pérdida de accesibilidad HTML | QA física temprana y mantener acceso web mientras se resuelven gaps |
| App publicada con firma desconocida | Auditar paquete y Play App Signing antes de fijar release |
| Producción de arte supera presupuesto | Animación por estados y poses reutilizadas; priorizar mesa/compañero/guardianes |

Decisiones de fase 0: dispositivos mínimos, revisión baseline, motor/plugins exactos, estado externo de la app Android, concurrencia esperada, alcance final de arte/voz, fecha objetivo y responsables disponibles. Ninguna impide preparar este plan; todas deben resolverse antes de prometer una fecha de publicación.

## 14. Definición de terminado

- [ ] Cuenta existente recupera el mismo usuario, colección y progreso; no hay fusión por correo ni starter duplicado.
- [ ] Onboarding, 12 niveles, equipo, colección y Hoy cumplen la matriz de alcance.
- [ ] Servidor sigue validando cartas, marcas, rivales, resultados y grants; cliente no recibe el mazo futuro.
- [ ] Suspensión, reconexión, takeover y respuestas tardías están probados en web+Android.
- [ ] Sobres, monedas y tablas resisten reintentos sin doble grant/consumo.
- [ ] Build release sin dev-auth/reset, pagos legacy ni recompensas con valor.
- [ ] Contratos y contenido compartido soportan web y versiones instaladas acordadas.
- [ ] Accesibilidad y presupuestos medidos por dispositivo; limitaciones documentadas y resueltas para flujos esenciales.
- [ ] APK/AAB reproducibles, firmas respaldadas, secretos ausentes y requisitos de distribución verificados.
- [ ] Soporte, privacidad/eliminación, runbook, backup y reversión comprobados.
- [ ] No hay defectos P0/P1 abiertos; P2 aceptados quedan registrados con responsable.
- [ ] Se validó el build instalado contra el backend previsto y el jugador puede completar un recorrido real.

## 15. Referencias

Fuentes locales: `CLAUDE.md`, ADR-001, estado de implementación, `CAMPAIGN_MODE_V1.md`, `CAMPAIGN_AUTH_SETUP.md`, componentes y servicios enumerados en este documento. Las definiciones históricas de agentes no sustituyen al ADR ni al código actual.

Fuentes técnicas consultadas el 12 de octubre de 2026:

- [Exportación Android de Godot](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_android.html): toolchain, firmas y AAB.
- [HTTPRequest de Godot](https://docs.godotengine.org/en/stable/classes/class_httprequest.html): REST, solicitudes simultáneas y permiso INTERNET.
- [Exportación web de Godot](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html): Compatibility/WebGL y limitación actual de C#.
- [Renderers de Godot](https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html): selección según plataforma.
- [Deep links móviles de Supabase](https://supabase.com/docs/guides/auth/native-mobile-deep-linking): retorno de autenticación.
- [Sesiones Supabase](https://supabase.com/docs/guides/auth/sessions): access/refresh y ciclo de sesión.

La documentación estable cambia; fijar las versiones elegidas y volver a consultar requisitos Android/Play cuando se prepare la release.
