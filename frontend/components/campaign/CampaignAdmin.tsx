"use client";

import { useCallback, useEffect, useState } from "react";
import { useCampaignAuth } from "./CampaignAuthProvider";

type Dashboard = {
  updated_at: string;
  active_week: number;
  median_seconds: number | null;
  funnel: Record<string, number>;
  levels: { level: number; attempts: number; victory?: number; defeat?: number; abandoned?: number; calls: number; errors: number }[];
  actions: Record<string, number>;
  recent: { alias: string; level: number; result: string; calls: number; stars: number; at: string }[];
  players: { alias: string; email: string | null; verified: boolean; news: boolean; step: string; games: number; levels: number; opened: number; sealed: number; free_copies?: number; games_before_first_custom_board?: number | null }[];
};
const steps = [["registered", "Registrados"], ["profile", "Perfil completo"], ["adopted", "Adoptaron"], ["tutorial", "Tutorial listo"], ["played", "Jugaron"], ["won", "Ganaron"], ["opened", "Abrieron sobre"], ["played_again", "Volvieron a jugar"]];
const outcomes: Record<string, string> = { victory: "Victoria", defeat: "Derrota", abandoned: "Abandono", paused: "Pausa", active: "En curso", enemy_buenas: "Cierre rival", phase: "Cambio de figura" };
const labels: Record<string, string> = { mark: "Marcar", claim: "Cantar ¡Buenas!", powerup: "Usar ayuda", pause: "Pausar", resume: "Reanudar", continue: "Siguiente figura", abandon: "Abandonar", takeover: "Recuperar control" };
const journey: Record<string, string> = { egg: "Huevo", axo: "Adopción", board: "Primera tabla", practice: "Práctica", complete: "Mapa" };
const formatDate = (value: string) => new Date(value).toLocaleString("es-MX", { timeZone: "America/Mexico_City", dateStyle: "short", timeStyle: "short" });

export default function CampaignAdmin() {
  const { authenticated, ready, getAccessToken, client } = useCampaignAuth();
  const [data, setData] = useState<Dashboard>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [showContacts, setShowContacts] = useState(false);
  const refresh = useCallback(async () => {
    setError("");
    setBusy(true);
    try {
      const token = await getAccessToken();
      const res = await fetch("/api/v1/campaign-auth/owner-dashboard", { headers: { Authorization: `Bearer ${token ?? ""}` }, cache: "no-store" });
      const result = await res.json();
      if (!res.ok) throw new Error(result.detail ?? "No se pudo cargar el panel.");
      setData(result);
    } catch (cause) {
      setData(undefined);
      setError(cause instanceof Error ? cause.message : "No se pudo cargar el panel.");
    } finally { setBusy(false); }
  }, [getAccessToken]);

  useEffect(() => { if (ready && authenticated) void refresh(); }, [ready, authenticated, refresh]);

  return <main className="journey owner-dashboard">
    <header className="owner-heading">
      <div><p className="eyebrow">Axolotto · Acceso privado</p><h1>Panel de la beta</h1></div>
      <a href="/play/campaign">Volver al juego</a>
    </header>
    {error && <p className="journey-error" role="alert">{error}</p>}
    {!ready ? <p role="status">Comprobando acceso…</p> : !authenticated ?
      <form className="journey-panel owner-login" onSubmit={event => {
        event.preventDefault();
        if (!client || busy) return;
        const email = String(new FormData(event.currentTarget).get("email")).trim();
        setBusy(true);
        setError("");
        void client.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + "/play/campaign" } })
          .then(({ error }) => { if (error) throw error; setSent(true); })
          .catch(() => setError("No se pudo solicitar el enlace. Prueba desde tu cuenta de Axolotto."))
          .finally(() => setBusy(false));
      }}>
        <h2>Entra con tu cuenta de propietario</h2>
        <label>Correo <input type="email" name="email" autoComplete="email" required /></label>
        <button className="primary" disabled={busy || sent || !client}>{sent ? "Enlace solicitado" : "Enviar enlace de acceso"}</button>
        {sent && <p role="status">Abre el enlace del correo en este navegador y vuelve a este panel.</p>}
      </form> : !data ? <p role="status">{busy ? "Consultando métricas…" : "No hay datos disponibles para esta sesión."}</p> : <>
      <div className="owner-toolbar"><small>Actualizado {formatDate(data.updated_at)} · Hora de CDMX</small><button onClick={() => void refresh()} disabled={busy}>{busy ? "Actualizando…" : "Actualizar"}</button></div>
      <section className="owner-metrics" aria-label="Resumen de la beta">
        {[["Jugadores de beta", data.funnel.registered ?? 0], ["Jugaron en 7 días", data.active_week], ["Ganaron un duelo", data.funnel.won ?? 0], ["Duración mediana", data.median_seconds === null ? "—" : `${Math.floor(data.median_seconds / 60)} min ${data.median_seconds % 60} s`]].map(([label, value]) =>
          <article className="journey-panel" key={label}><span>{label}</span><strong>{value}</strong></article>)}
      </section>
      <section className="journey-panel">
        <h2>Del registro a la siguiente partida</h2>
        <div className="owner-funnel">{steps.map(([key, label]) => {
          const value = data.funnel[key] ?? 0;
          return <div key={key}><span>{label}</span><progress aria-label={label} max={Math.max(1, data.funnel.registered ?? 0)} value={value} /><strong>{value}</strong></div>;
        })}</div>
      </section>
      <section className="journey-panel">
        <h2>Dificultad por nivel</h2>
        {data.levels.length ? <div className="owner-scroll"><table><thead><tr>{["Nivel", "Intentos", "Victorias", "Derrotas", "Abandonos", "Cantos", "Errores"].map(label => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>{data.levels.map(row => <tr key={row.level}><th>{row.level}</th><td>{row.attempts}</td><td>{row.victory ?? 0}</td><td>{row.defeat ?? 0}</td><td>{row.abandoned ?? 0}</td><td>{row.calls}</td><td>{row.errors}</td></tr>)}</tbody></table></div> : <p>Todavía no hay duelos de campaña.</p>}
      </section>
      <section className="journey-panel">
        <h2>Jugadores</h2>
        <label className="owner-contact-toggle"><input type="checkbox" checked={showContacts} onChange={event => setShowContacts(event.target.checked)} /> Mostrar datos de contacto</label>
        {data.players.length ? <div className="owner-scroll"><table><thead><tr>{["Alias", "Paso", "Partidas", "Niveles ganados", "Sobres abiertos", "Sobres cerrados", "Copias libres", "Partidas antes de armar tabla", ...(showContacts ? ["Correo", "Novedades"] : [])].map(label => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>{data.players.map((player, index) => <tr key={index}><th>{player.alias}</th><td>{journey[player.step] ?? player.step}</td><td>{player.games}</td><td>{player.levels}</td><td>{player.opened}</td><td>{player.sealed}</td><td>{player.free_copies ?? "—"}</td><td>{player.games_before_first_custom_board ?? "—"}</td>{showContacts && <><td>{player.email ?? "—"}{player.email && <small>{player.verified ? "Verificado" : "Sin verificar"}</small>}</td><td>{player.news ? "Aceptó" : "Sin permiso"}</td></>}</tr>)}</tbody></table></div> : <p>Aún no hay registros de beta.</p>}
      </section>
      <section className="journey-panel">
        <h2>Partidas recientes</h2>
        {data.recent.length ? <div className="owner-scroll"><table><thead><tr>{["Jugador", "Nivel", "Resultado", "Cantos", "Estrellas", "Último cambio"].map(label => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>{data.recent.map((run, index) => <tr key={index}><th>{run.alias}</th><td>{run.level || "Diario"}</td><td>{outcomes[run.result] ?? run.result}</td><td>{run.calls}</td><td>{run.stars}</td><td>{formatDate(run.at)}</td></tr>)}</tbody></table></div> : <p>Sin actividad de partidas.</p>}
      </section>
      <section className="journey-panel">
        <h2>Acciones durante la partida</h2>
        <ul className="owner-actions">{Object.entries(data.actions).sort((a,b) => b[1] - a[1]).map(([action, count]) => <li key={action}>{labels[action] ?? action} <strong>{count}</strong></li>)}</ul>
        {!Object.keys(data.actions).length && <p>Todavía no hay acciones registradas.</p>}
      </section>
    </>}
  </main>;
}
