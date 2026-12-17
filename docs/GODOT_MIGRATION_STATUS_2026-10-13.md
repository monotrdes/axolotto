# Migración Godot: desarrollo local y nuevas pantallas

Fecha: 13 de octubre de 2026. Versión QA: 0.3.0 / code 3. Continúa el plan; aún no es una release pública.

## Decisión de este corte

El usuario confirmó que Supabase todavía no está configurado y pidió usar de momento una DB local. Se habilitó un entorno de desarrollo SQLite persistente y una entrada explícita para la cuenta de prueba. Este entorno no habilita pagos, blockchain comercial, canje físico ni premios con valor. `PRODUCT_MODE=non_gambling` se mantiene.

FastAPI conserva la autoridad de partidas y colección. El cliente Godot se comunica por HTTP real con el backend local; no calcula resultados/grants como sustituto del servidor. SQLite es una decisión temporal para desarrollo y no demuestra la concurrencia/row locks de PostgreSQL.

## Implementado

| Área | Resultado |
|---|---|
| Backend local | Harness de campaña/producto con servicios y auth existentes; escucha solo en 127.0.0.1:8012 |
| Base de datos | `.local/godot-campaign.db`, persistente, con marcador de propiedad, WAL y timeout; rechazo de DB ajena o ruta fuera de `.local` |
| Acceso | Botón explícito para cuenta local; requiere build debug, loopback, configuración de desarrollo y handshake de política/marcador |
| Identidad | Únicamente `local:campaign-player`; no es una identidad pública futura ni se fusiona por correo |
| Colección | 54 identidades, filtros, copias/seriales, libres/bloqueadas; campos comerciales físicos ignorados por la UI |
| Sobres | Resultado servidor → sellado → revelación carta a carta → resumen; recuperación mantiene request_id/grant; no doble entrega |
| Monedas | Obtención de sobre con monedas gratuitas; no compra/transferencia de monedas |
| Hoy | Reto diario con equipo prestado, misiones, racha, calendario servidor, ecos, invitaciones y copiar enlace |
| Tutorial | Práctica interactiva de tres marcas; no otorga progreso/recompensas de partida; permite omitirla |
| Equipo | Axolotito, tablas según espacios del servidor, una ayuda disponible y ritmo cómodo; favorito en memoria por sesión |
| Herramientas | Importador de configuración pública, runtime Python aislado, launcher local y runner de integración real |

No se modificaron los archivos de backend/frontend que contenían el trabajo previo. Los routers se reutilizan desde el harness nuevo; se añadió `.local/` al ignore para DB, runtime y logs.

## Evidencia actual

- Godot MCP ejecutó el cliente real y reportó una ejecución sin errores en Godot 4.7.2.
- Tests headless: contratos (10 snapshots de sesión/bootstrap), transporte/auth, construcción de UI (387 checks), colección y Hoy/práctica (10 checks).
- UI renderizada y captura de colección: 388 checks con OpenGL/NVIDIA. No son métricas de rendimiento Android.
- Python: 16 passed en el entorno aislado Python 3.12. Deprecaciones de dependencias y datetime heredadas; ninguna se presenta como reparada.
- **Integración real Godot → HTTP → FastAPI → SQLite: 31 checks pasaron.**
- El runner usó una DB distinta a la del juego: login local, bootstrap de 54 cartas, perfil sintético, onboarding, inicio de partida, validación de marca no cantada, replay sin doble error, pausa/reanudación/abandono, colección, sobre con monedas, replay de copias, Hoy, logout y restauración del mismo starter/onboarding.
- Resultado de partida de ese smoke: `abandoned`; no se afirma una victoria HTTP real. Los fixtures anteriores sí contienen victoria/fases producidas por servicios.
- La DB del juego y sus datos se conservaron al cambiar el proceso al runtime Python 3.12 aislado.
- APK debug regenerada, con paquete `to.axolot.godot.staging`, arm64, code 3; pendiente de instalación en teléfono físico.

Artefactos locales: `godot-client/builds/axolotto-qa.apk`, `collection-preview.png` y `live-local-report.json`. Se verificaron la firma y la exclusión de fixtures/previews/config.local después del build final; el ejemplo local público sin secretos sí está incluido. No se publicaron artefactos en Play.

APK final: 51,076,933 bytes; SHA-256 `37B32D5ADB3FC45B43DFAAFE2B1CC93E4EBABC01F86C7C1B9A20F31833739956`.

El corte anterior tenía 64 pruebas focales de backend pasadas; no se vuelven a presentar como una ejecución nueva de este corte. Aquí se ejecutaron los tests nuevos del harness y la integración real.

## Cómo continuar jugando en esta computadora

1. El backend de desarrollo quedó iniciado en `http://127.0.0.1:8012`. Estado/PID propio en `.local/godot-backend-process.json`; logs en `.local`.
2. El proyecto Godot está preparado con `config.local.json` no versionado. Abrir `project.godot` y ejecutar `main.tscn`.
3. Pulsar **Entrar en la cuenta local**, completar perfil/tutorial y jugar. El progreso queda en SQLite.
4. Para reiniciar el backend: `tools/godot/run_local_backend.ps1`. No ejecutar dos instancias en el mismo puerto ni eliminar la DB para reiniciar.
5. Android necesita `adb reverse tcp:8012 tcp:8012` antes de abrir la APK QA, con teléfono autorizado por USB. No hay exposición de esta API a la LAN.

La cuenta pública Supabase/Google y sus migraciones de identidad quedan para otra fase. No se guardan refresh tokens en texto plano ni se añade un fallback local a release.

## Pendientes del siguiente corte

- Taller: crear/desmontar tablas, selección de copias libres, equipo persistido y estadísticas con IDs de assets/copies correctamente diferenciados.
- Narrativa y mapa por regiones con la fuente de contenido compartida; animación del compañero/guardianes, audio y ayudas visuales.
- Accesibilidad y ciclo de vida en dispositivo físico; medir FPS, memoria, consumo y tiempo de respuesta.
- Probar victory/replay/takeover de extremo a extremo con Godot en un recorrido más largo, además del smoke actual.
- Supabase/Google, almacenamiento Android protegido y futura migración explícita de identidad local si se decide conservar ese progreso.
- AAB/firma release, compatibilidad de versiones, PostgreSQL concurrency, rollout y reversión.

## Contexto de seguridad

MCP fog sigue sin estar disponible: nuevas entradas `AuthSession.login_local`, `local/status`, harness/runner; validadores de local identity y propiedad/contención SQLite; datos de desarrollo y DB quedan bajo `.local` ignorado. Al restablecer el grafo, incorporar estos símbolos y actualizar overlays con su esquema real. No se inventó un resultado fog ni se escribieron memorias personales.

## Corte 0.4.0 — taller y narrativa

Este corte sustituye los pendientes de taller y contenido del corte 0.3.0, conservando su evidencia histórica.

- Taller nativo: seleccionar 16 copias disponibles de identidades distintas en orden de filas, crear, equipar, consultar estadísticas y desmontar con confirmación. El equipo persistido se restaura desde el backend; previews no envían solicitudes.
- Corrección acotada del backend: creación repetida con el mismo request_id devuelve el mismo tablero aunque las copias ya estén bloqueadas; payload distinto produce 409. Se respeta el orden elegido al construir el layout.
- Cuatro regiones, libro de doce episodios, seis guardianes y retratos con tres expresiones. El exportador AST deriva shared/campaign-content/story.json y godot-client/data/story.json de story.ts, sin ejecutar código. La web todavía utiliza su fuente TypeScript.
- Intro reconocida por el servidor antes de comenzar partida; lectura bloqueada según progreso autorizado.
- Victoria real mediante Godot → HTTP → SQLite y reloj real: primer intento, turno 21. Reclamo repetido conservó exactamente una recompensa de 40 monedas gratuitas y el crecimiento de primera victoria. Las 1099 comprobaciones del bucle no son 1099 casos independientes.
- Verificación actual: 64 tests focales de backend y 20 Python de migración aprobados; dos Node para narrativa; suites Godot de contratos, transporte, colección, Hoy/práctica y taller aprobadas; UI 395 comprobaciones headless y 396 con render. Smoke HTTP de 31 checks aprobado con DB aislada; ese smoke termina en abandoned, distinto de la prueba de victoria.
- Captura inspeccionada: godot-client/builds/story-preview.png. Godot MCP ejecutó main sin errores.
- Backend local reiniciado con el código corregido, conservando .local/godot-campaign.db. PID propio actual en .local/godot-backend-process.json; API 127.0.0.1:8012.
- APK debug 0.4.0/code 4: 51,098,038 bytes. Firma v2/v3 verificada. SHA-256 B8BA94F0620EAA90300382A8F628B3C28D7EC0B259E69095540FD7F4285FE128.

Pendientes: audio/animación, accesibilidad y rendimiento Android físico, identidad pública Supabase/Google, concurrencia PostgreSQL y distribución release. SQLite y firma debug no validan esos gates. Persisten deprecaciones heredadas; aapt2 reporta referencia themed_icon ausente en el template Android, sin impedir el build ni la verificación de firma.

Fog MCP continúa no disponible. Para reindexar: WorkshopRepository/View, StoryCatalog y exportador; revisar create_board como sink de escritura y sus validaciones de ownership, payload repetido y orden. No se inventaron resultados del grafo. No se realizó commit ni despliegue.
