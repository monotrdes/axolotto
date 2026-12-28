const allow = document.querySelector('#permitir');
const decline = document.querySelector('#rechazar');
const status = document.querySelector('#estado');
const panel = document.querySelector('#publicidad');
const unit = panel.querySelector('ins');
const nonce = document.currentScript.nonce;
let started = false;

decline.addEventListener('click', () => {
  if (started) {
    location.reload();
    return;
  }
  status.textContent = 'La guía sigue disponible sin publicidad.';
});

allow.addEventListener('click', () => {
  if (started) return;
  started = true;
  allow.disabled = true;
  decline.textContent = 'Retirar permiso de publicidad';
  status.textContent = 'Publicidad permitida durante esta visita a la guía.';
  panel.hidden = false;

  const observer = new MutationObserver(() => {
    if (unit.dataset.adStatus !== 'unfilled') return;
    panel.hidden = true;
    observer.disconnect();
  });
  observer.observe(unit, { attributes: true, attributeFilter: ['data-ad-status'] });

  const script = document.createElement('script');
  script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9196212832112740';
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.nonce = nonce;
  script.dataset.privacyTreatments = 'disablePersonalization';
  script.addEventListener('error', () => {
    panel.hidden = true;
    observer.disconnect();
    status.textContent = 'La publicidad no está disponible. Puedes seguir leyendo.';
  }, { once: true });
  (window.adsbygoogle ??= []).push({});
  document.head.append(script);
});
