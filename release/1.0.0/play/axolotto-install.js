(() => {
  if (!/^\/play\/campaign(?:\/online)?\/?$/.test(location.pathname)) return;

  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const mobile = ios || navigator.userAgentData?.mobile === true || /Android/.test(navigator.userAgent);
  if (!mobile) return;

  const standalone = matchMedia("(display-mode: standalone)");
  if (standalone.matches || navigator.standalone === true) return;

  const root = document.getElementById("root");
  if (!root) return;

  navigator.serviceWorker?.register("/axolotto-app-worker.js", { scope: "/play/" }).catch(() => {
    // Installation guidance remains available if this browser blocks workers.
  });

  const dismissalKey = "axolotto-install-invite-dismissed";
  try {
    if (localStorage.getItem(dismissalKey) === "1") return;
  } catch { /* The panel can still be dismissed on this page. */ }

  let promptEvent;
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    promptEvent = event;
  });

  const entry = document.createElement("aside");
  entry.className = "axo-install-entry";
  entry.setAttribute("aria-label", "Axolotto como app");
  entry.innerHTML = '<img src="/axolotto-logo-192.png" width="42" height="42" alt="">'
    + '<div class="axo-install-copy"><strong>Axolotto como app</strong>'
    + '<p>Juega a pantalla completa.</p></div>'
    + '<button class="axo-install-action" type="button">Instalar</button>'
    + '<button class="axo-install-dismiss" type="button" aria-label="Cerrar invitación de instalación">×</button>';
  const button = entry.querySelector(".axo-install-action");
  const dismiss = entry.querySelector(".axo-install-dismiss");
  document.body.append(entry);

  const dialog = document.createElement("dialog");
  dialog.className = "axo-install-dialog";
  dialog.setAttribute("aria-labelledby", "axo-install-heading");
  dialog.innerHTML = '<h2 id="axo-install-heading">Instalar Axolotto</h2>'
    + (ios
      ? '<p>En Safari, toca <strong>Compartir</strong> y elige <strong>Agregar a la pantalla de inicio</strong>. Si aparece <strong>Abrir como app web</strong>, actívalo y toca <strong>Agregar</strong>.</p>'
      : '<p>Abre el menú de tu navegador y elige <strong>Instalar aplicación</strong> o <strong>Agregar a la pantalla de inicio</strong>.</p>')
    + '<form method="dialog"><button type="submit">Entendido</button></form>';
  document.body.append(dialog);
  const activeRound = ".family-table--duel, .journey-match";
  const inRound = () => root.matches(activeRound) || root.querySelector(activeRound);
  const roundObserver = new MutationObserver(() => {
    if (inRound()) dialog.close();
  });
  dialog.addEventListener("close", () => roundObserver.disconnect());

  function showGuide() {
    if (inRound()) return;
    dialog.showModal();
    roundObserver.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  }

  function hideInstaller() {
    if (dialog.open) dialog.close();
    entry.remove();
    dialog.remove();
  }

  dismiss.addEventListener("click", () => {
    try { localStorage.setItem(dismissalKey, "1"); } catch { /* Storage may be unavailable. */ }
    hideInstaller();
  });

  button.addEventListener("click", async () => {
    if (!promptEvent) {
      showGuide();
      return;
    }

    const install = promptEvent;
    promptEvent = undefined;
    button.disabled = true;
    try {
      await install.prompt();
      const { outcome } = await install.userChoice;
      if (outcome === "accepted") hideInstaller();
    } catch {
      showGuide();
    } finally {
      button.disabled = false;
    }
  });

  window.addEventListener("appinstalled", hideInstaller, { once: true });
  standalone.addEventListener("change", event => {
    if (event.matches) hideInstaller();
  });
})();
