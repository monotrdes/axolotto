/**
 * storeChannel.ts — detecta si la app corre dentro de un canal de tienda
 * (TWA de Play Store, build con flag NEXT_PUBLIC_STORE_BUILD, o parámetro ?source=twa).
 *
 * Usado para condicionar el flujo de canje físico según las políticas de tienda.
 * Reglas de juego: el canje físico siempre ocurre en axolot.to, fuera de la app.
 */

const SESSION_KEY = 'axo_source_twa';

let _cached: boolean | null = null;

export function isStoreChannel(): boolean {
  if (typeof window === 'undefined') return false;
  if (_cached !== null) return _cached;

  // 1. Build-time flag (set en CI/CD para la build de Play Store)
  if (process.env.NEXT_PUBLIC_STORE_BUILD === '1') {
    _cached = true;
    return true;
  }

  // 2. Flag persistido en sessionStorage de una visita anterior
  try {
    if (sessionStorage.getItem(SESSION_KEY) === '1') {
      _cached = true;
      return true;
    }
  } catch {}

  // 3. Parámetro ?source=twa en la URL de arranque — persiste en sessionStorage
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('source') === 'twa') {
      sessionStorage.setItem(SESSION_KEY, '1');
      _cached = true;
      return true;
    }
  } catch {}

  // 4. Referrer de Android TWA (el launcher inyecta android-app:// como referrer)
  try {
    if (document.referrer.startsWith('android-app://')) {
      _cached = true;
      return true;
    }
  } catch {}

  _cached = false;
  return false;
}
