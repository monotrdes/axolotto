# Axolotto v1.0.1

Actualización del 28 de diciembre de 2026. La pantalla de acceso muestra la tabla del invitado y el tutorial presenta las 16 cartas antes de la práctica. El botón HTML de [Google](https://developers.google.com/identity/branding-guidelines#render_html_button_element) mantiene el flujo OAuth existente. Las partidas son gratuitas. La etiqueta `v1.0.0` fija la referencia inicial para las versiones siguientes.

## Comprobar esta versión

Desde esta carpeta, con Node 22 o posterior, ejecuta

```sh
node verify.cjs
node source/api/test.cjs
node source/api/test-social.cjs
python -B source/api/test_names.py
```

La última prueba requiere FastAPI. La primera contrasta las huellas de los archivos, reconstruye la portada y vuelve a generar el JavaScript y el CSS de campaña en `build/play`. Los resultados deben coincidir con los archivos publicados.

## Estructura

- `landing/` contiene la portada, la práctica y los avisos públicos. La guía en /aprende la sirve un Worker separado.
- `play/` contiene el cliente de invitado, la campaña, Online, las cartas, la música y los recursos visuales de la versión activa.
- `source/landing/` contiene las fuentes de la portada. `source/game/` conserva el cliente previo verificado y las modificaciones de lanzamiento que se compilan sobre él. Las anclas de código y huellas están fijadas para detectar cambios de base.
- `source/api/` conserva los dos módulos de rutas modificados, el reconocimiento OG, el validador de nombres y la atribución por fuente. Los dos módulos de rutas pertenecen a app/api/v1/endpoints y los servicios de Python a app/services. Son componentes del despliegue privado y requieren sus dependencias del servidor.
- `preview.png` y `tutorial.png` muestran la pantalla de acceso y la primera tabla con datos de prueba en móvil.

## Próximas versiones

Crea una rama desde la etiqueta y conserva la referencia original. Para una nueva versión cambia las fuentes, genera nuevos archivos con huella y verifica las rutas de invitado, campaña y Online antes de activar el HTML. La carpeta de lanzamiento es la referencia de lo que se sirvió. Los módulos históricos del resto del repositorio pueden tener diferencias.

El arranque completo necesita el backend privado, PostgreSQL, autenticación y la configuración externa. El reinicio de la campaña y la selección de cuentas OG se realizaron una sola vez en el servidor. Actualizar el juego conserva la base de datos. Los archivos de entorno, respaldos de jugadores, claves, imágenes privadas y operaciones administrativas se mantienen fuera del repositorio público.
