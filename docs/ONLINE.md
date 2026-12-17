# Axolotto Online

Las mesas son gratuitas. Cada participante marca sus propias tablas con la baraja compartida. El servidor valida ¡Buenas! y abre dos segundos para empates. Cada tabla ganadora suma un punto al marcador de la reunión. El Gran Pocito usa tabla llena en la quinta o décima ronda según la configuración del anfitrión.

## Prueba cerrada

1. Aplicar las migraciones en una base de datos de ensayo y arrancar el backend con `PRODUCT_MODE=non_gambling` y `ENABLE_FREE_ONLINE=true`.
2. Si se usa el servidor de beta estática, habilitar también `AXO_FREE_ONLINE=true` en su configuración local. Apuntar la compilación de Next.js al backend de ensayo mediante `NEXT_PUBLIC_API_URL`. Para probar en teléfonos, usar un origen HTTPS accesible desde los dispositivos y autorizado por el backend.
3. Crear una mesa, copiar el enlace y abrirlo desde otro navegador sin cuenta. Repetir en Chrome Android y Safari iOS con dos y ocho personas.
4. Seleccionar varias tablas, marcar coincidencias individualmente, reconectar durante la ronda y comprobar el marcador al terminar. Completar el ciclo del Gran Pocito con las dos frecuencias.
5. Confirmar que la bandera desactiva la API y que jugar no cambia monedas ni estrellas. Mantener la bandera apagada en producción hasta completar las pruebas.

## Personalización y anuncios

Los sobres base usan las monedas actuales de campaña. Probar kits de contenido fijo con vista previa, como fichas de cempasúchil, un marco y un vestuario. La venta real queda sujeta al proceso comercial de ADR-001.

Una prueba posterior de anuncios voluntarios puede otorgar un beneficio cosmético personal en la tienda o en Hoy. El proveedor, la audiencia y el consentimiento se validan antes de activar el formato. Evaluar $20 MXN para quitar anuncios únicamente si se incorporan anuncios automáticos.

## Amigos y partida pública

Comparte tu código de amistad y acepta solicitudes desde Online. El anfitrión puede invitar directamente a sus amistades desde una mesa privada. Las invitaciones aparecen durante cinco minutos.

La primera ronda pública es de línea. Las revanchas anuncian su figura antes de confirmar las tablas, y la quinta ronda de la misma mesa es El Gran Pocito. La búsqueda intenta reunir cuatro personas y completa las plazas a los ocho segundos con guardianes identificados como IA.
