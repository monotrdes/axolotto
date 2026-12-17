# Estado inicial de la migración Godot

Fecha: 12 de octubre de 2026. Corte: base nativa y primera APK QA; fase 1 todavía abierta.

## Entregado

- Proyecto `godot-client/project.godot`, Godot 4.7.2 con GDScript y Compatibility.
- Cliente REST HTTPS, Supabase OTP/refresh en memoria, configuración pública, guardas de identidad y generación de solicitudes.
- Bootstrap, perfil, recorrido inicial de onboarding, mapa servidor, selección inicial de tabla/ritmo, mesa nativa y estados de partida.
- Polling sin caché y sin solicitudes superpuestas; pausa/suspensión, cambio de controlador, reintentos con el mismo payload/request_id y recuperación de acceso.
- Representación de cartas/figuras/marcas, ayudas disponibles, claim durante active/enemy_buenas y resultados recibidos del servidor.
- 54 imágenes del catálogo y arte de regiones reutilizado. Vista de contratos de solo lectura separada del cliente real.
- APK debug `godot-client/builds/axolotto-qa.apk`, arm64, paquete `to.axolot.godot.staging`, versión 0.1.0 / code 1.
- Scripts de verificación, construcción, captura de contratos y descarga selectiva de plantilla Android oficial.

La interfaz es el primer corte funcional de integración, no el arte/audio final ni la paridad de todas las pantallas. La APK solicita configurar las URLs y clave pública de Supabase; el ejemplo no contiene una instancia configurada.

## Evidencia de este corte

| Verificación | Resultado |
|---|---|
| Importación/editor Godot | Correcta en 4.7.2 |
| MCP Godot | get_project_info, run_project, get_debug_output, stop_project, launch_editor ejecutados; última ejecución sin errores |
| Contratos GDScript | 10 fixtures reales; 0 fallos en validación y casos negativos |
| Transporte GDScript | URL/clave pública, timeout/idempotencia, identidad, refresh único, DTO inválido, pausa y orden poll→acción: pass |
| UI headless | 379 checks de construcción/recursos/estados/recuperación, sin enviar requests de juego |
| UI renderizada | 380 checks incluida captura `godot-client/builds/contract-preview.png` con renderer OpenGL/NVIDIA |
| Utilidades Python | 7 passed; deprecaciones existentes de pydantic/python_multipart |
| Backend campaña | 64 passed en SQLite aislado: auth, sessions, journey, service, balance |
| Exportación Android | Exit 0, APK creada y alineada; firma v2/v3 verificada |
| Contenido APK | Catálogo incluido; tests, fixtures, escena de preview y config.local excluidos |
| Dispositivo físico | `adb devices` no encontró dispositivo; no se instaló ni ejecutó allí |
| API pública | Probe de lectura de `/api/v1/product/policy` recibió 502 Cloudflare con UA Godot y navegador; intento anterior sin UA recibió 403. No demuestra un recorrido autenticado |

SHA-256 de la APK producida en este corte: `2C95893010528CBDC35A628F7FD159658BBBBBB4BA63604AC50C8EE51148EDE5`.

Tamaño: 51,043,142 bytes. Build observado: Android build-tools 36.1.0, target SDK 36, Java 21.0.10, plantilla oficial 4.7.2.stable. La inspección aapt2 reportó una referencia de themed_icon sin recurso en la plantilla; no impidió firma/export y requiere revisión de iconos Android antes de release.

Los fixtures proceden de servicios actuales sobre una cuenta sintética en SQLite efímero, avanzando reloj y enviando acciones válidas. Hay inicio, llamada, marca, pausa, reanudación, fase, enemy_buenas, victoria y abandono. No se modificó mazo privado para fabricarlos. No son evidencia de OAuth/HTTP real, concurrencia PostgreSQL, rendimiento Android ni release público.

## Conservación del trabajo previo

Antes de editar se guardaron los 106 archivos ya modificados/nuevos y sus SHA-256 en:

`C:\Users\imzet\AppData\Local\Axolotto\migration-baselines\20261012-122004\`

La revisión base quedó registrada en `head.txt`. Al comparar el manifiesto tras implementar, 0 de esos 106 archivos cambió. No se hizo commit, merge, despliegue ni modificación del taskboard. El trabajo nuevo se mantiene en directorios separados dentro de la rama existente `codex/axolotto-campaign`.

## Próximos entregables, en orden

1. Configurar un backend de staging accesible y Supabase público/SMTP; probar OTP real, bootstrap y partida con cuenta de prueba, sin usar producción para generar grants.
2. Instalar APK en Android físico y verificar retorno, suspensión, pérdida de red, control entre web/app y TalkBack. Fijar modelos de referencia y presupuestos de desempeño con evidencia.
3. Persistencia protegida con Keystore y Google con callback verificado; no guardar tokens en `user://` plano.
4. Completar onboarding interactivo, selección de equipo/ayudas y accesibilidad de todos los estados. Dividir la presentación inicial en escenas reutilizables.
5. Fuente compartida de narrativa/catálogo, mapa/guardianes y dirección audiovisual de los 12 niveles.
6. Colección, sobres, monedas gratuitas, tablas selladas/taller, Hoy y soporte.
7. Concurrencia PostgreSQL, compatibilidad de versiones, AAB/firma release, privacidad/eliminación y rollout/reversión.

No se marca la fase 1 completa: falta acceso real, recorrido autenticado en dispositivo y recuperación de cuenta legacy comprobada de extremo a extremo. La compilación de APK no reemplaza esas verificaciones.

## Registro de contexto y seguridad

Los MCP fog/shadowbrain no están expuestos y `.claude/settings.json` no configura fog en este checkout. Se verificó el código directamente. No se ejecutaron fog_brief/inspect/impact/decisions/overlay y no se inventó un resultado del grafo.

Al restablecer fog, indexar y registrar:

| Tipo | Símbolos / motivo |
|---|---|
| Entradas | `campaign_app._ready`, notificaciones Android, acciones de controles y callback OTP |
| Red | `ApiClient.request/send_json`, `AuthSession._auth_request`; URLs públicas configuradas, HTTPS y sin redirects |
| Validadores | `ClientConfig.permits_url/is_public_supabase_key`, `CampaignContract.validate_bootstrap/validate_session` |
| Datos sensibles | access/refresh token de AuthSession/ApiClient, correo ingresado, perfil/nickname; tokens solo en memoria |
| Operación | tools/godot scripts de build/verificación y lectura HTTPS de ZIP oficial; sin secretos de firma versionados |

La actualización de overlays queda pendiente de disponibilidad de fog y su esquema real. No se escribieron memorias personales. Producto permanece `non_gambling`; el cliente no llama pagos/P2P/NFT comerciales ni concede resultados locales.

## Uso

Ver `godot-client/README.md` y `docs/PLAN_MIGRACION_CLIENTE_GODOT.md`. La escena `contract_preview.tscn` es útil para revisar UI sin credenciales; la APK exportada ejecuta `main.tscn` con acceso real, no ese preview.
