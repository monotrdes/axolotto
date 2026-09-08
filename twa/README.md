# TWA — Axolotto en la Play Store

La app de Android es la PWA envuelta en una Trusted Web Activity: **todo lo que se prueba
en web es exactamente lo que corre en la app**. Este directorio solo contiene la
configuración del wrapper; no hay código Android que mantener.

## Requisitos previos (una sola vez)

1. La PWA debe estar servida en `https://axolot.to` con el manifest y el service worker
   ya presentes en el repo (`frontend/app/manifest.ts`, `frontend/public/sw.js`).
2. Node 18+ y JDK 17 en la máquina donde se haga el build (puede ser el server Linux).
3. Cuenta de Google Play Console (USD $25 una vez). Cuenta personal nueva: Google exige
   **12 testers durante 14 días en closed testing** antes de poder publicar en producción.

## Build

```bash
npm i -g @bubblewrap/cli
cd twa
bubblewrap init --manifest https://axolot.to/manifest.webmanifest   # o usa el twa-manifest.json de este dir
bubblewrap build   # genera app-release-signed.apk y .aab; crea el signing key la primera vez
```

- Sube el **.aab** a Play Console.
- Guarda el keystore generado (`android.keystore`) FUERA del repo y respáldalo: sin él no
  hay updates. No lo commitees jamás.

## Digital Asset Links (obligatorio — sin esto la TWA muestra la barra del navegador)

1. Obtén el SHA-256 del signing key: `keytool -list -v -keystore android.keystore`
   (o de Play Console → App integrity si usas Play App Signing — usa ESE, no el local).
2. Copia `assetlinks.template.json` a `frontend/public/.well-known/assetlinks.json`
   reemplazando el fingerprint.
3. Verifica que `https://axolot.to/.well-known/assetlinks.json` responda 200 (nginx debe
   servir la ruta `.well-known` — revisar config si da 404).

## Variables del canal tienda

- La TWA arranca en `/play?source=twa` → el frontend detecta el canal (`lib/storeChannel.ts`)
  y desactiva el flujo de canje físico in-app (redirige a la web) y cualquier cosa
  no permitida por Play.
- El build web de tienda se despliega con `NEXT_PUBLIC_STORE_BUILD` **sin definir**
  (la detección runtime por `?source=twa` basta; el flag existe para forzarlo si algún
  día se separa el deploy).

## Pendiente para fase de cobro (NO en este scaffold)

Cobrar AXF dentro de la TWA requiere Play Billing vía **Digital Goods API**:
`bubblewrap` flag `--alphaDependencies` + `enableGooglePlayBilling`, productos creados en
Play Console, y validación server-side de compras con la Play Developer API en el backend
(nuevo gateway junto a `payment_gateway/mercadopago_gateway.py`). Hasta entonces, la TWA
puede lanzarse sin venta de AXF in-app (los packs se compran en la web) — validar esta
estrategia contra la política de Payments antes del release de producción.
