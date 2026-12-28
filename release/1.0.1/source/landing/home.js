'use strict';
const el = id => document.getElementById(id);
const share = document.querySelector('.share');
share.hidden = false;
let timeout;
share.onclick = async () => {
  const url = 'https://axolot.to/';
  const show = message => {
    clearTimeout(timeout);
    el('copied').hidden = false;
    el('copied').textContent = message;
    timeout = setTimeout(() => { el('copied').hidden = true; }, 4000);
  };
  try {
    if (navigator.share) await navigator.share({title:'Axolotto', text:'¿Quién canta ¡Buenas! primero?', url});
    else { await navigator.clipboard.writeText(url); show('Enlace copiado'); }
  } catch (error) {
    if (error.name !== 'AbortError') show(url);
  }
};

const row = [...document.querySelectorAll('.row button')];
const order = [1,0,3,2];
const voice = new Audio();
const fx = new Audio();
let step = 0;
function play(track, path) {
  track.src = '/campaign-v3/' + path + '.mp3';
  const slider = el(track === voice ? 'volume' : 'effects');
  track.volume = Number(slider.value)/100;
  track.muted = slider.value === '0';
  track.play().catch(error => {
    if (track === voice && error.name !== 'AbortError') el('hint').textContent = 'Sin audio. Puedes seguir con el nombre de la carta.';
  });
}
for (const [id, clip] of [['volume', voice], ['effects', fx]]) el(id).oninput = () => {
  clip.volume = Number(el(id).value)/100;
  clip.muted = el(id).value === '0';
};
function update() {
  const done = step >= 4;
  el('progress').textContent = done ? 'Línea completa' : 'Nube canta · ' + (step+1) + ' de 4';
  el('name').textContent = done ? (step === 4 ? '¡Canta la victoria!' : '¡Ganaste!') : row[order[step]].lastChild.textContent;
  el('voice').hidden = done;
  el('hint').textContent = '';
  el('claim').hidden = step !== 4;
  el('replay').hidden = el('next').hidden = step !== 5;
}
el('voice').onclick = () => play(voice, 'pregones-mx/nombre-mujer/' + row[order[step]].dataset.id);
row.forEach((card, i) => {
  card.setAttribute('aria-label', card.lastChild.textContent);
  card.onclick = event => {
    if (i !== order[step]) {
      el('hint').textContent = 'Esa todavía no. Busca ' + el('name').textContent + '.';
      play(fx,'game-sound/invalid');
      return;
    }
    voice.pause();
    card.disabled = true;
    card.setAttribute('aria-pressed','true');
    ++step;
    play(fx,'game-sound/' + (step === 4 ? 'ready' : step === 3 ? 'near' : 'mark'));
    update();
    if (event.detail === 0) (step === 4 ? el('claim') : row.find(b => !b.disabled)).focus();
  };
});
el('claim').onclick = event => {
  play(voice,'game-sound/buenas-maria');
  step = 5;
  update();
  if (event.detail === 0) el('next').focus();
};
el('replay').onclick = event => {
  voice.pause();
  play(fx,'game-sound/deal');
  order.push(order.shift());
  row.forEach(card => {card.setAttribute('aria-pressed','false'); card.disabled = false;});
  step = 0;
  update();
  if (event.detail === 0) row[0].focus();
};
update();
el('practice').hidden = false;

// Only an accepted campaign link can initiate measurement. Keep the first
// source for game activity and count at most one landing per video and tab.
function videoAttribution() {
  const allowed = new Set([
    'ep000v0', // QA only, excluded from reports
    'ep001v4','ep002v4','ep003v4','ep004v4','ep005v4','ep006v4','ep007v4',
    'ep008v3','ep009v4','ep010v4','ep011v3','ep012v3','ep013v3','ep014v4',
    ...Array.from({length:14},(_,i)=>'st'+String(i+1).padStart(3,'0')+'h1'),
    ...Array.from({length:16},(_,i)=>'post'+String(i+1).padStart(2,'0'))
  ]);
  const query = new URLSearchParams(location.search);
  const socialCodes = new Set(['ig01','wa01','tt01','yt01']);
  const social = query.has('src');
  const tags = query.getAll(social ? 'src' : 'fb');
  const tagged = tags.length === 1 && (social ? !query.has('fb') && socialCodes.has(tags[0]) : allowed.has(tags[0])) &&
    (tags[0] !== 'ep000v0' || location.search === '?fb=ep000v0');
  const choice = el('source-choice');
  if (tagged && social) {
    el('source-title').textContent = '¿Medimos cómo llegaste?';
    choice.querySelector('p').textContent = 'Si aceptas, Axolotto contará tus entradas y partidas por red con dos cookies de 30 días. Puedes jugar sin aceptar.';
    choice.querySelector('details p').textContent = 'Guardamos el primer origen y un código aleatorio de navegador. Puedes retirar el permiso en «Medición de enlaces» al pie. Si después aceptas enlaces de Facebook, Perno Studio también podrá contar visitas y pasos de acceso sin tu correo.';
  }
  if(tagged && tags[0].startsWith('post')) {
    el('source-title').textContent = '¿Qué publicación te trajo?';
    const explanation = choice.querySelector('details p');
    explanation.textContent = explanation.textContent.replace('del video','de la publicación').replace('del primer video','de la primera publicación');
  }
  const settings = el('medicion');
  const clear = el('source-clear');
  const counted = 'axo_visit_counted_' + tags[0];
  const options = '; Domain=axolot.to; Path=/; Secure; SameSite=Lax; Max-Age=';
  function savedSource() {
    try {
      const cookie = document.cookie.split('; ').find(part => part.startsWith('axo_fb='));
      return cookie && (allowed.has(cookie.slice(7)) || socialCodes.has(cookie.slice(7)));
    } catch { return false; }
  }
  function countVisit() {
    if (!tagged || social || !savedSource() || !/(?:^|; )axo_fb=(?:post|ep|st)/.test(document.cookie)) return;
    try {
      if (sessionStorage.getItem(counted)) return;
      sessionStorage.setItem(counted, '1');
      fetch('https://perno-control-v1.tridyland-public.workers.dev/api/axo-visit', {
        method: 'POST', mode: 'cors', credentials: 'omit', keepalive: true,
        redirect: 'error', referrerPolicy: 'no-referrer',
        headers: {'Content-Type': 'text/plain'}, body: tags[0]
      }).then(response => { if (!response.ok) sessionStorage.removeItem(counted); })
        .catch(() => { try { sessionStorage.removeItem(counted); } catch {} });
    } catch { /* Unavailable browser storage must not interfere with play. */ }
  }
  function finish(message) {
    choice.hidden = true;
    settings.hidden = !savedSource();
    el('source-result').textContent = message;
    el('source-result').focus({preventScroll:true});
  }
  el('source-no').onclick = () => finish('¡Listo! Puedes jugar sin compartir el origen.');
  el('source-yes').onclick = () => {
    if (!tagged || choice.hidden) return;
    try {
      if (!savedSource()) document.cookie = 'axo_fb=' + tags[0] + options + 2592000;
    } catch { /* Storage blocked. */ }
    if (!savedSource()) return finish('No se guardó la cookie. Puedes seguir jugando.');
    countVisit();
    el('source-cleared').textContent = '';
    finish('¡Gracias! Puedes retirar el permiso en «Medición de enlaces», al pie de esta página.');
  };
  clear.onclick = () => {
    try { document.cookie = 'axo_fb=' + options + 0; } catch { /* Check below. */ }
    clear.hidden = !savedSource();
    el('source-result').textContent = '';
    const status = el('source-cleared');
    status.textContent = clear.hidden
      ? 'Permiso retirado. Solicitamos al juego que elimine la otra cookie y los registros asociados.'
      : 'No se pudo borrar. Revisa las cookies de axolot.to en tu navegador.';
    status.focus({preventScroll:true});
    if (clear.hidden) {
      fetch('https://play.axolot.to/api/v1/axolotto-attribution/forget', {
        method:'POST', mode:'no-cors', credentials:'include', keepalive:true,
        referrerPolicy:'no-referrer'
      }).catch(() => {
        status.textContent = 'Permiso retirado. Vuelve al juego para completar el borrado.';
      });
    }
  };
  settings.hidden = !savedSource();
  choice.hidden = !tagged || !settings.hidden;
  if (!choice.hidden) el('portada').classList.add('with-source');
  if (!settings.hidden) countVisit();
  if (location.hash === '#medicion' && settings.hidden) {
    settings.hidden = false;
    clear.hidden = true;
    el('source-cleared').textContent = 'No hay un permiso activo en este navegador.';
  }
  return tagged && !social;
}
const facebookVisit = videoAttribution();

// The public campaign URL never applies a referral automatically.
const invitations = new URLSearchParams(location.search).getAll('invita');
if (!new URLSearchParams(location.search).has('src') && ((invitations.length === 1 && invitations[0] === '1') || (facebookVisit && !invitations.length))) {
  const friends = document.querySelector('.play .friends');
  friends.textContent = 'Invitar amigos';
  const help = document.createElement('span');
  help.id = 'invite-help';
  help.textContent = 'En Online, crea una mesa y comparte el código. Para el distintivo Amigo del cenote, invita desde Hoy en Campaña. Requiere tutorial, nivel 3 y revisión.';
  friends.setAttribute('aria-describedby',help.id);
  el('portada').append(help);
  const play = document.querySelector('.play');
  const offer = document.createElement('a');
  offer.className = 'fb-gift';
  offer.href = 'https://play.axolot.to/play/campaign?invita=1';
  const heading = document.createElement('strong');
  const stock = document.createElement('span');
  const detail = document.createElement('span');
  stock.setAttribute('aria-live','polite');
  heading.textContent = 'Sobre de Facebook →';
  stock.textContent = 'Consulta la disponibilidad al entrar';
  detail.textContent = 'Un sobre por cuenta con Google.';
  offer.append(heading,stock,detail);
  play.prepend(offer);
  const campaign = play.querySelector('.campaign');
  campaign.href = offer.href;
  campaign.firstChild.textContent = 'Jugar campaña ';
  campaign.querySelector('span').textContent = 'Guarda tu avance con Google';
  const updateOffer = async () => {
    try {
      const r = await fetch('https://play.axolot.to/api/v1/campaign-journey/welcome-pack/stock', {credentials:'omit', cache:'no-store',referrerPolicy:'no-referrer', signal:AbortSignal.timeout(6000)});
      if (!r.ok) return;
      const {total,remaining} = await r.json();
      if (total !== 500 || !Number.isInteger(remaining) || remaining < 0 || remaining > total) return;
      heading.textContent = remaining ? 'Entrar por mi sobre gratis →' : 'Sobres agotados · Jugar gratis →';
      stock.textContent = remaining ? (remaining===1 ? 'Queda 1 sobre de Facebook' : 'Quedan '+remaining+' de 500 sobres de Facebook') : 'Ya se entregaron los 500 sobres de Facebook.';
      detail.textContent = remaining ? 'Entra con Google. Abre el sobre al llegar al mapa.' : 'Puedes seguir jugando sin cuenta.';
      offer.href = remaining ? campaign.href : play.querySelector('.primary').href;
    } catch {}
  };
  updateOffer();
  window.addEventListener('pageshow',e=>{if(e.persisted)updateOffer()});
}



