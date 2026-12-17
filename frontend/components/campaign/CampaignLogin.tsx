"use client";

import { useEffect, useState } from "react";
import { useCampaignAuth } from "./CampaignAuthProvider";
import PrintedCard from "../festival/PrintedCard";
import { campaignCardImage } from "./CampaignPrimitives";

export default function CampaignLogin() {
  const {
    client,
    configured,
    localAccess,
    loginLocal,
    joinBeta,
    error: sessionError,
  } = useCampaignAuth();
  const [email, setEmail] = useState("");
  const [invite, setInvite] = useState("");
  useEffect(() => {
    setInvite(new URLSearchParams(location.hash.slice(1)).get("beta") ?? "");
  }, []);
  const closed = process.env.NEXT_PUBLIC_CAMPAIGN_CLOSED === "true";
  const otp = process.env.NEXT_PUBLIC_CAMPAIGN_EMAIL_OTP === "true";
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo entrar. Intenta otra vez.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function sendCode() {
    if (!client) return;
    const { error } = await client.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: !closed, emailRedirectTo: window.location.origin + "/play/campaign" },
    });
    if (error) throw error;
    setSent(true);
    setCooldown(60);
  }
  return (
    <section className="campaign-login" aria-labelledby="campaign-login-title">
      <header className="beta-brand">
        <img src="/brand/carta-01.svg" alt="" />
        <strong>Axolotto</strong>
        {closed && <span>Beta por invitación</span>}
      </header>
      <div className="beta-loteria-art" aria-hidden="true">
        <span className="beta-art-card beta-art-left"><PrintedCard number={22} name="La Monarca" image={campaignCardImage(22)} /></span>
        <span className="beta-art-card beta-art-right"><PrintedCard number={46} name="El Sol" image={campaignCardImage(46)} /></span>
        <span className="beta-art-card beta-art-center"><PrintedCard number={1} name="El Axolotl" image={campaignCardImage(1)} /></span>
        <img className="beta-art-token" src="/campaign-v3/fichas/corcholata.webp" alt="" />
        <span className="beta-art-spark beta-art-spark-left">✦</span><span className="beta-art-spark beta-art-spark-right">✧</span>
      </div>
      <h1 id="campaign-login-title">¡Buenas! Tu tabla te espera</h1>
      <p className="beta-intro">Adopta un Axolotito y juega lotería mexicana con los guardianes del Festival Lunar.</p>
      {invite ? <form className="beta-join-form" onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        void run(() => joinBeta(invite, String(fields.get("beta-email")), fields.has("beta-news")));
      }}>
        <label className="beta-email-label">Tu correo
          <input type="email" name="beta-email" autoComplete="email" placeholder="tucorreo@ejemplo.com" maxLength={254} required disabled={busy} aria-describedby="beta-email-note" />
        </label>
        <p id="beta-email-note">Asociamos tu correo con tus partidas para mejorar la beta.</p>
        <label className="beta-news-choice">
          <input type="checkbox" name="beta-news" disabled={busy} />
          <span>Quiero recibir novedades de Axolotto <small>Opcional</small></span>
        </label>
        <button className="primary beta-join-button" disabled={busy}>{busy ? "Preparando tu aventura…" : "Entrar a jugar"}<span aria-hidden="true">→</span></button>
        <p className="beta-save-note">Guardamos tu progreso en Axolotto. Por ahora, vuelve desde este navegador para continuar.</p>
      </form> : closed && <p>Entra con tu correo invitado o <a href="https://play.axolot.to/">prueba una ronda sin cuenta</a>.</p>}
      <footer className="beta-legal"><a href="/terms">Términos</a><a href="/privacy">Privacidad</a></footer>
      {!configured ? (
        <div role="status">
          <h2>Estamos preparando el acceso</h2>
          <p>
            Mientras tanto, <a href="https://axolot.to/#ronda">prueba una ronda sin cuenta</a>.
          </p>
        </div>
      ) : (
        <>
          {localAccess && (
            <>
              <button onClick={loginLocal}>Entrar en esta computadora</button>
              <p>Cuenta local de desarrollo. No se usa en producción.</p>
            </>
          )}
          {client && !invite && (
            <>
              {process.env.NEXT_PUBLIC_CAMPAIGN_GOOGLE === "true" && (<><button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const path =
                      window.location.pathname === "/play/campaign/recover"
                        ? "/play/campaign/recover"
                        : "/play/campaign";
                    const { error } = await client!.auth.signInWithOAuth({
                      provider: "google",
                      options: {
                        redirectTo: `${window.location.origin}${path}`,
                      },
                    });
                    if (error) throw error;
                  })
                }
              >
                Continuar con Google
              </button><p>o usa tu correo</p></>)}
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void run(async () => {
                    if (!sent) return sendCode();
                    if (!otp) return;
                    const { error } = await client!.auth.verifyOtp({
                      email: email.trim(),
                      token: code.trim(),
                      type: "email",
                    });
                    if (error) throw error;
                  });
                }}
              >
                <label>
                  Correo electrónico
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    disabled={sent || busy}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                {sent && otp && (
                  <>
                    <p>Escribe el código que enviamos a {email}.</p>
                    <label>
                      Código
                      <input
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        required
                        value={code}
                        onChange={(event) => setCode(event.target.value)}
                      />
                    </label>
                  </>
                )}
                {sent && !otp ? <p role="status">Revisa {email} y abre el enlace en este mismo navegador para entrar. Si no llega, revisa la carpeta de spam.</p> : <button disabled={busy}>
                  {busy ? "Un momento…" : sent ? "Entrar" : otp ? "Enviar código" : "Enviar enlace"}
                </button>}
              </form>
              {sent && (
                <>
                  <button
                    disabled={busy || cooldown > 0}
                    onClick={() => run(sendCode)}
                  >
                    {cooldown ? `Reenviar en ${cooldown} s` : otp ? "Reenviar código" : "Reenviar enlace"}
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => {
                      setSent(false);
                      setCode("");
                      setError(null);
                    }}
                  >
                    Cambiar correo
                  </button>
                </>
              )}
              {process.env.NEXT_PUBLIC_PRIVY_APP_ID && <a href="/play/campaign/recover">Recuperar mi cuenta anterior</a>}
            </>
          )}
        </>
      )}
      {(error || sessionError) && <p role="alert">{error || sessionError}</p>}
    </section>
  );
}
