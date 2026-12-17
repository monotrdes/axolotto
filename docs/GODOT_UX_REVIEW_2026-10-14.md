# Revisión UX del cliente Godot — 0.5.0

Fecha: 14 de octubre de 2026. Alcance: cliente nativo Godot y su conexión al backend actual, con desarrollo SQLite explícito. La web se utilizó como referencia de reglas y contenido. Se conserva PRODUCT_MODE=non_gambling y la autoridad del servidor.

## Cambios por flujo

| Vista / flujo | Mejora aplicada | Verificación |
|---|---|---|
| Acceso | Cuenta local explícita; estado de carga; validación de correo y código; código bloqueado hasta solicitarlo; foco al recibirlo | Acceso local real; validación del código revisada en fuente. Supabase todavía no configurado |
| Conexión | Cancelar/Volver; URLs y modo local validados antes de escribir; campos Supabase no editables en modo local | Navegación y construcción; no se prueba una cuenta remota |
| Perfil | Campos con etiquetas persistentes; explicación del mínimo de edad actual; aceptación explícita; guardado bloquea solicitudes repetidas | Guardado real por la interfaz |
| Tutorial | Pasos comprensibles en español; práctica de cuatro cartas de una fila; ¡Buenas! explícito para finalizar; salto opcional | Práctica y finalización única; recorrido real de pasos persistidos |
| Viaje / mapa | Siguiente episodio recomendado; doce niveles por región; motivo de bloqueo; retomar partida existente antes de iniciar otra | Regresión de IDs numéricos JSON y estados de desbloqueo |
| Preparación | Objetivos antes de empezar, reglas de una sola tabla, límites de selección, ayudas descritas, estrellas explicables; empezar siempre visible fuera del scroll | Construcción de equipo y comienzo real desde el botón |
| Libro / relato | Bloqueos explicados; volver a libro/equipo según contexto; intro reconocida antes de comenzar; error de reconocimiento impide empezar sin confirmación | Apertura de relato y comienzo real |
| Partida | Esquema con variantes manuales de figuras; cantos anteriores; repetir voz; tablas identificadas; ¡Buenas! fijo visible; acción pendiente bloquea nuevas marcas | Ancho 360 px, foco/scroll, ventanas de claim, clases numéricas JSON |
| Ayudas | Destello y Radar visibles y con etiquetas; ayudas traducidas; estilos expirados retirados al recibir estado nuevo | Activación/expiración y marks con IDs float del JSON |
| Pausa / recuperación | Estado en español; reanudar claro; control de otro dispositivo explícito; Atrás contextual; recuperación de solicitud conservando su identidad | Pausa/reanudación real; transporte/reintentos y construcción de UI |
| Resultados | Victoria, derrota y abandono diferenciados; resultado y recompensas antes de la tabla; siguiente episodio/repetir consultan progreso actualizado | Resultado al inicio y recorrido real de abandono/mapa; victoria real del corte previo |
| Colección / sobres | Filtros visibles; estados vacíos y monedas faltantes; copias expandibles; revelación/resumen entendibles; grid adaptable | Suites de colección, capturas de las tres etapas y contenido real de inventario |
| Taller | Equipo primero, un solo scroll; requisitos de 16 identidades claras; nombre obligatorio; borrador entre vistas; posición conservada; desmontaje confirmado con consecuencias | Suite de taller; borrador entre paneles en recorrido HTTP real |
| Hoy | Carga y consulta fallida con siguiente acción; actividades completas/futuras claras; invitaciones traducidas y borrador conservado; reconciliar POST incierto mediante GET | Suite de Hoy y consulta del panel real |
| Ajustes / ayuda | Preferencias locales persistidas; voz no disponible explicada; prueba de voz; reglas y práctica accesibles; logout confirmado | Construcción/capturas y logout/restauración real; voz depende del dispositivo |

## Correcciones funcionales encontradas al revisar UX

- Atrás ya no termina la aplicación desde cualquier panel. En partida solicita pausa antes de confirmar cierre; si la acción queda pendiente, ofrece recuperación.
- Godot interpreta números JSON como float. La comparación directa Array.has(int) ocultaba episodios del mapa, marcas y efectos de ayudas. Se normaliza la comparación y se cubren las regresiones.
- La carga del equipo persistido mantiene el estado ocupado hasta terminar; evita presentar el tutorial como disponible mientras la navegación posterior sigue pendiente.
- Actualizar el estado de partida conserva desplazamiento y foco. Tras marcar la casilla enfocada, el foco pasa a otra casilla disponible. Los cambios críticos de estado llevan al inicio para ver el resultado.
- El taller ya no tiene dos áreas de desplazamiento anidadas y conserva borrador dentro de la sesión/cuenta. Cerrar sesión limpia el borrador.
- Los datos de descubrimiento opcionales de las vistas de fixtures no provocan errores al inspeccionar un sobre.

No se cambió el cálculo de victoria, mazo, recompensas, azar o desbloqueos. La guía describe reglas públicas; el botón ¡Buenas! depende de claim_ready confirmado por el backend.

## Evidencia

- Godot 4.7.2: suites de contratos, transporte/auth, colección, taller, Hoy/práctica y UI aprobadas. UI smoke: 395 comprobaciones. Nueva suite UX: 80 comprobaciones, incluyendo viewport real de 360 × 800.
- Recorrido real de interfaz: 28 comprobaciones Godot → HTTP → FastAPI → SQLite aislada en puerto 8013. Usa handlers/botones de perfil y tutorial, navegación, borrador, relato, inicio, pausa, reanudación, abandono, vuelta al mapa, Hoy, logout y re-login. Conserva la DB de prueba; no modifica la DB del jugador.
- 20 pruebas Python de migración y dos pruebas Node de derivación narrativa aprobadas. Persisten deprecaciones heredadas de dependencias.
- 22 estados renderizados en `godot-client/builds/ux/`; capturas con fixtures sin identidad ni llamadas HTTP. Se inspeccionaron acceso, conexión, perfil, tutorial, mapa, equipo, relato, colección, taller, Hoy, libro, ajustes, reglas, etapas de sobre y seis estados de partida. Las capturas no son métricas Android ni una prueba con usuarios.
- Godot MCP ejecutó el cliente final y devolvió salida sin errores ni warnings de GDScript.

Reproducir:

```powershell
tools/godot/verify_client.ps1 -GodotPath '<Godot_console.exe>'
tools/godot/verify_live_local.ps1 -GodotPath '<Godot_console.exe>' -TestScript tests/live_ux_test.gd
# Capturas: requiere ventana y render; datos de fixtures solamente.
Godot_console.exe --path godot-client --script tests/ux_visual_capture.gd
```

## Artefacto y estado local

APK QA: `godot-client/builds/axolotto-qa.apk`, 0.5.0/code 5, arm64, paquete `to.axolot.godot.staging`, firma debug v2/v3 verificada. 51,122,801 bytes. SHA-256 `62619EEFF1FFC5207032C8C00E5C43CCA67AE5D86C013EE2FF66936C22D6EB28`.

Se verificó que el paquete no incluye tests, escenas de previews ni config.local.json privada. Aapt2 conserva el warning de themed_icon ausente en el template Android, sin impedir verificación de firma.

También se extrajo el script compilado de preparación desde la APK y se ejecutó en un proyecto QA aislado: mostró el objetivo nuevo. Esto comprueba que el artefacto contiene la implementación actual y no solo que el código fuente pasa pruebas. `tests/apk_script_test.gd` debe ejecutarse en un proyecto aislado con PatternGuide y el `.gdc` extraído; cargarlo junto a su clase fuente homónima provoca un conflicto de registro.

API local disponible en `127.0.0.1:8012`; SQLite existente `.local/godot-campaign.db` conservada. Proceso propio registrado en `.local/godot-backend-process.json`. El cliente final quedó ejecutándose en main.

## Pendiente para validar en dispositivo

Teléfono Android físico, TalkBack, teclado virtual, pausa/reanudación real del sistema, áreas seguras, rendimiento/batería y pruebas de comprensión con jugadores. Supabase/Google, PostgreSQL concurrente y firma/AAB de distribución siguen fuera de la validación local. Esta APK es de pruebas.

Fog MCP no está disponible en esta sesión; se contrastó el código real y no se inventaron resultados del grafo. Al restaurarlo, registrar PatternGuide, navegación contextual, preferencias locales y runners de UX con sus entradas/escrituras/validaciones reales. No se publicaron cambios, hicieron commits ni se escribieron memorias personales.
