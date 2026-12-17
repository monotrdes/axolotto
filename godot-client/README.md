# Axolotto: primer cliente nativo

Godot 4.7.2, GDScript, Compatibility. La cuenta y las partidas siguen siendo autoritativas en FastAPI/PostgreSQL. Este directorio inicia la migración; no sustituye aún al producto web.

## Qué existe

- Proyecto importable y escena principal nativa.
- Conexión REST, acceso Supabase por correo OTP y renovación coordinada.
- Perfil/onboarding inicial, mapa de niveles del servidor y selección de una tabla/ritmo.
- Sesión: cartas, marcas, figuras, pausa, cambio de control, ayudas presentes en el snapshot, Buenas y resultado.
- Polling serial, IDs estables de reintento, aislamiento de identidad y tratamiento de suspensión.
- 54 imágenes existentes empaquetadas y regiones reutilizadas.
- Colección, copias y seriales, apertura de sobres en tres estados y obtención con monedas gratuitas.
- Pantalla Hoy con reto diario, misiones, calendario, ecos e invitaciones; sin grants locales ni reintentos ciegos de POST.
- Práctica interactiva del tutorial y equipo con selección de Axolotito, tablas según espacios desbloqueados, ayuda y ritmo.
- APK debug de staging, separado del paquete de la app web/TWA.
- Vista de contratos de solo lectura y tests con snapshots producidos por servicios reales.

## Abrir y ejecutar

Abrir `project.godot` con la versión fijada en `toolchain.json`. F6 en `scenes/contract_preview.tscn` muestra snapshots de pruebas; F5 ejecuta el cliente de acceso real. El MCP Godot puede inspeccionar y ejecutar cualquiera de las dos escenas.

La escena de contratos no inicia sesión ni simula avance/recompensas. Su resultado de victoria se generó mediante acciones válidas del backend sobre una base aislada. Se excluye de la APK junto con los tests.

## Configuración pública

### Desarrollo local con SQLite (13 de octubre)

Por decisión del usuario, el desarrollo continúa temporalmente sin Supabase. El backend local reutiliza las rutas y servicios reales y guarda progreso en `../.local/godot-campaign.db`. No se convierte el APK en autoridad de partida: FastAPI sigue validando y persiste en SQLite.

```powershell
# Desde la raíz; usa el entorno Python aislado ya preparado
.\tools\godot\run_local_backend.ps1
```

El servidor escucha exclusivamente `http://127.0.0.1:8012`. Abrir Godot con `config.local.json` copiado de `config.local.example.json` y pulsar **Entrar en la cuenta local**. No hay inicio automático: el cliente verifica el marcador local y la política gratuita antes de enviar la identidad de desarrollo.

La cuenta local es de prueba y conserva starter, perfil, onboarding, partidas y colección. No es una cuenta Supabase ni se fusiona automáticamente con una cuenta pública futura. La primera entrada permite completar el perfil y el tutorial.

Solo debug + API loopback + configuración explícita permite este acceso. Se rechazan hosts remotos, bearer tokens en el harness y otras identidades de desarrollo. La versión release no puede activarlo. No se montan routers económicos ni reset.

Para Android QA, conectar un teléfono autorizado y usar:

```powershell
adb reverse tcp:8012 tcp:8012
adb install -r godot-client/builds/axolotto-qa.apk
```

La APK QA 0.3.0 carga el ejemplo local por su feature de desarrollo, pero mantiene el botón de entrada explícita. El reverse es necesario: localhost en el teléfono debe apuntar al backend de esta computadora. No hay prueba física completada todavía.

```powershell
# Prueba real Godot → HTTP → SQLite en otro archivo/puerto aislados
.\tools\godot\verify_live_local.ps1 -GodotPath 'C:\ruta\Godot_console.exe'
```

El runner conserva su DB de prueba independiente y detiene solo el proceso que creó en el puerto 8013. No altera la cuenta local del juego.

### Supabase para una fase posterior

Completar `config.example.json` mediante una copia no versionada `config.local.json`, o usar «Configurar conexión» dentro de la aplicación. Prioridad: `user://client_config.json` → `res://config.local.json` → ejemplo.

Campos: `api_base_url` (incluye `/api/v1`), `web_base_url`, `supabase_url`, `supabase_public_key`. Se admite `sb_publishable_*` o JWT legacy con rol anon; se rechazan claves secret/service-role. No introducir secretos de proveedor, tokens personales ni contraseña de DB.

Solo HTTPS; HTTP localhost/127.0.0.1 puede habilitarse expresamente en debug mediante `allow_local_http`. Un teléfono necesita una API accesible con HTTPS; localhost en Android no es esta computadora.

La configuración nativa no hereda las variables Next.js automáticamente. `config.local.json` se excluye de export: para esta APK QA usar la pantalla de conexión. La clave pública de Supabase no sustituye la configuración SMTP/OTP del proyecto. El ejemplo no contiene una instancia Supabase configurada.

Los access/refresh tokens permanecen en memoria. Al cerrar la app se vuelve a pedir acceso. No se guardan en texto plano; persistencia protegida con Keystore y Google/App Links son entregables pendientes.

Antes de bootstrap, una cuenta Privy antigua debe usar la recuperación web: el vínculo exige pruebas de ambas identidades. No se fusionan colecciones por correo.

## Verificar

Desde la raíz, sustituir las rutas por las de cada equipo:

```powershell
.\tools\godot\verify_client.ps1 -GodotPath 'C:\ruta\Godot_console.exe' -PythonPath 'C:\ruta\python.exe'
```

Los tests Python requieren las dependencias del backend. Usan SQLite efímero; no prueban bloqueo/concurrencia de PostgreSQL ni acceso OAuth real. El script detecta errores del motor aunque un proceso termine con exit code 0.

```powershell
# Opcional: regenerar fixtures con servicios reales y sin conexión a producción
python tools/godot/capture_campaign_fixtures.py
# Instalar solo las plantillas Android de la versión exacta mediante rangos HTTPS
python tools/godot/install_android_templates.py
```

## Construir Android QA

```powershell
.\tools\godot\build_android.ps1 -GodotPath 'C:\ruta\Godot_console.exe' -AndroidSdkPath 'C:\ruta\Android\Sdk' -JavaSdkPath 'C:\ruta\jdk'
```

Salida: `builds/axolotto-qa.apk`, debug, arm64-v8a, `to.axolot.godot.staging`. No publicar en Play: faltan firma release, AAB y gates de distribución. APKs/cachés/keystores no se versionan.

Para probar con un teléfono autorizado en ADB:

```powershell
adb install -r godot-client/builds/axolotto-qa.apk
```

No se instala automáticamente en dispositivos. La APK contiene la interfaz real, no la escena de fixtures. La construcción exitosa no demuestra ejecución en Android.

## Límites actuales

El corte 0.5.0 añade navegación estable, Atrás contextual, práctica de una fila con ¡Buenas!, guía visual de figuras, historial de cantos, Radar/Destello visibles, resultados al inicio de la vista y borrador del taller conservado entre paneles. El equipo guardado se restaura desde el backend al iniciar sesión. La configuración se valida antes de guardarse y las preferencias de accesibilidad persisten en este dispositivo.

Quedan Google, persistencia segura para identidad pública, animación/audio y prueba TalkBack y ciclo de vida físico.

No hay campaña offline, economía comercial ni canje físico. Resultado, mazo privado, estrellas y grants permanecen en el servidor. Comparar memoria/FPS/batería en Android sigue pendiente. La web continúa como referencia y recuperación.

Auditoría UX actual: `../docs/GODOT_UX_REVIEW_2026-10-14.md`. Estado técnico anterior: `../docs/GODOT_MIGRATION_STATUS_2026-10-13.md`. Plan: `../docs/PLAN_MIGRACION_CLIENTE_GODOT.md`.

Regresiones: `tools/godot/verify_client.ps1`. Recorrido de interfaz real aislado: `tools/godot/verify_live_local.ps1 -GodotPath '<ruta>' -TestScript tests/live_ux_test.gd`. Capturas de estados con fixtures, sin HTTP: Godot `--path godot-client --script tests/ux_visual_capture.gd`; requiere render gráfico y guarda `builds/ux/`.
