"use client";

import { useEffect, useState } from "react";
import { useCampaignAuth } from "./CampaignAuthProvider";

/** Account display only: removing an identity cannot silently orphan game data. */
export default function CampaignAccount() {
  const { client, localAccess, userId, logout, betaGuest, getAccessToken, protectBeta, error: authError } = useCampaignAuth();
  const [providers, setProviders] = useState<string[]>([]);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [news, setNews] = useState(false);
  const [contactReady, setContactReady] = useState(false);
  const [contactBusy, setContactBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sent, setSent] = useState(false);
  const [verified, setVerified] = useState(false);
  useEffect(() => {
    if (!userId || localAccess) return;
    let alive = true;
    void getAccessToken().then(async token => {
      const response = await fetch("/api/v1/campaign-journey/beta-contact", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 404 && !betaGuest) return;
      if (!response.ok) throw new Error("No se pudo consultar tu correo.");
      const contact = await response.json();
      if (alive) {
        setEmail(contact.email ?? "");
        setVerified(contact.verified === true);
        setNews(contact.news_opt_in === true);
        setContactReady(true);
      }
    }).catch(() => { if (alive) setError("No se pudo consultar tu correo."); });
    return () => { alive = false; };
  }, [betaGuest, getAccessToken, localAccess, userId]);
  useEffect(() => {
    let alive = true;
    if (client && !betaGuest)
      void client.auth
        .getUser()
        .then(({ data, error }) => {
          if (!alive) return;
          if (error) {
            setError("No se pudo consultar tu cuenta. Vuelve a entrar.");
            return;
          }
          setEmail(previous => previous || data.user?.email || "");
          setProviders([
            ...new Set(
              data.user?.identities?.map((identity) => identity.provider) ?? [],
            ),
          ]);
        })
        .catch(() => {
          if (alive) setError("No se pudo consultar tu cuenta.");
        });
    return () => {
      alive = false;
    };
  }, [client, betaGuest]);
  return (
    <section aria-labelledby="campaign-account-heading">
      <h2 id="campaign-account-heading">Acceso y cuenta</h2>
      {betaGuest || contactReady ? <>
        <p>{verified ? "Tu progreso está vinculado a tu correo. Úsalo para continuar en otro dispositivo."
          : "Verifica tu correo para recuperar este mismo progreso desde otro dispositivo."}</p>
        {contactReady && <form onSubmit={event => {
          event.preventDefault();
          const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          const protecting = submitter?.value === "protect";
          setContactBusy(true);
          setError("");
          setSaved(false);
          void getAccessToken().then(async token => {
            const response = await fetch("/api/v1/campaign-journey/beta-contact", {
              method: "PUT",
              headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
              body: JSON.stringify({ email, news_opt_in: news }),
            });
            if (!response.ok) throw new Error("No se pudo guardar el correo.");
            const contact = await response.json();
            setEmail(contact.email);
            if (protecting) {
              await protectBeta(contact.email);
              setSent(true);
            } else setSaved(true);
          }).catch(cause => setError(cause instanceof Error ? cause.message : "No se pudo completar la solicitud."))
            .finally(() => setContactBusy(false));
        }}>
          <label>Correo de contacto
            <input type="email" autoComplete="email" maxLength={254} required readOnly={verified} value={email} onChange={event => { setEmail(event.target.value); setSaved(false); setSent(false); }} />
          </label>
          <label className="check"><input type="checkbox" checked={news} onChange={event => { setNews(event.target.checked); setSaved(false); }} /> Recibir novedades de Axolotto</label>
          {betaGuest && !verified && <button type="submit" value="protect" className="primary" disabled={contactBusy || sent}>
            {contactBusy ? "Un momento…" : "Proteger mi progreso"}
          </button>}
          <button type="submit" disabled={contactBusy}>Guardar preferencias</button>
          {sent && <p role="status">Abre el enlace del correo en este mismo navegador para terminar. Puedes seguir jugando mientras tanto.</p>}
          {saved && <p role="status">Preferencias guardadas.</p>}
        </form>}
      </> : <>
      <p>
        Correo privado:{" "}
        {email ||
          (localAccess && userId?.startsWith("local:")
            ? "Cuenta local de desarrollo"
            : "No disponible")}
      </p>
      <p>
        Métodos vinculados:{" "}
        {providers
          .map((provider) =>
            provider === "email"
              ? "Correo"
              : provider === "google"
                ? "Google"
                : provider,
          )
          .join(", ") || (localAccess ? "Esta computadora" : "Consultando…")}
      </p>
      </>}
      {betaGuest && authError && <p role="alert">{authError}</p>}
      <button
        onClick={() =>
          void logout().catch(() =>
            setError("No se pudo cerrar la sesión. Intenta otra vez."),
          )
        }
      >
        Cerrar sesión
      </button>
      <details>
        <summary>Solicitar eliminación de cuenta</summary>
        <p>
          La eliminación debe retirar también el acceso y respetar los plazos de
          conservación aplicables. Contacta soporte desde «Reportar problema» y
          solicita eliminar tu cuenta. Cerrar sesión no elimina tus datos.
        </p>
      </details>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
