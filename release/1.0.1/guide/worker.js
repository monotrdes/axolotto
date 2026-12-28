import adsTxt from './ads.txt';
import guide from './aprende.html';
import privacy from './privacidad.html';
import style from './aprende.css';
import adScript from './aprende-ads.js';

const routes = new Map([
  ['/ads.txt', [adsTxt, 'text/plain', 'public, max-age=300']],
  ['/aprende', [guide, 'text/html', 'private, no-store']],
  ['/aprende/privacidad', [privacy, 'text/html', 'public, max-age=300']],
  ['/aprende/guia.css', [style, 'text/css', 'public, max-age=300']],
  ['/aprende/anuncio.js', [adScript, 'text/javascript', 'public, max-age=300']],
]);

export default {
  fetch(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    const { pathname } = new URL(request.url);
    if (pathname === '/aprende/') return Response.redirect(new URL('/aprende', request.url), 308);
    const route = routes.get(pathname);
    if (!route) return new Response('Not found', { status: 404 });

    let [body, type, cache] = route;
    let policy = "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'";
    const adsEligible = pathname === '/aprende' &&
      env.APRENDE_ADS_ENABLED === 'true' && request.cf?.country === 'MX';
    if (adsEligible) {
      const nonce = crypto.randomUUID();
      body = body.replace('<!-- ad-controls -->', `
        <section class="preferences" aria-labelledby="preferencias">
          <h2 id="preferencias">Preferencias de publicidad</h2>
          <p>Si aceptas, Google podrá usar cookies y datos técnicos para mostrar y medir un anuncio sin personalización. La guía está disponible con cualquier elección. <a href="/aprende/privacidad">Aviso de privacidad</a>.</p>
          <div class="choices">
            <button type="button" id="permitir">Permitir publicidad</button>
            <button type="button" id="rechazar">Continuar sin publicidad</button>
          </div>
          <p id="estado" role="status"></p>
        </section>
        <aside id="publicidad" aria-label="Publicidad" hidden>
          <p>Publicidad</p>
          <ins class="adsbygoogle" data-ad-client="ca-pub-9196212832112740"
            data-ad-slot="8188157648" data-ad-format="auto" data-full-width-responsive="true"
            data-tag-for-age-treatment="1"></ins>
        </aside>
        <script nonce="${nonce}" src="/aprende/anuncio.js" defer></script>`);
      policy += `; script-src 'nonce-${nonce}' 'strict-dynamic' https:; frame-src https:; connect-src 'self' https:; img-src 'self' https: data:; style-src 'self' 'unsafe-inline' https:`;
    }

    return new Response(request.method === 'HEAD' ? null : body, {
      headers: {
        'Content-Type': `${type}; charset=utf-8`,
        'Cache-Control': cache,
        'Content-Security-Policy': policy,
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
};
