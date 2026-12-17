"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { API_BASE } from "@/lib/api";
import { cardArtwork } from "@/lib/cardArtwork";
import { useCampaignAuth } from "./CampaignAuthProvider";
import { playPregon, stopPregon } from "./pregones";
import type { Board, Bootstrap } from "./types";

type Player = { id: string; name: string; ready: boolean; wins: number; board_count: number; near: boolean; bot?: boolean };
type Table = { id: string; name: string; cards: number[]; marks: number[] };
type Room = {
  code: string; round: number; status: "waiting" | "playing" | "claiming" | "finished" | "closed";
  me: string; host: string; players: Player[]; boards: Table[]; called: number[]; winners: string[];
  pattern: string; pocito: number; is_grand: boolean; interval_ms: number;
  public?: boolean; waiting_ms?: number; guest_token?: string; winning_boards?: { player_id: string; board_id: string; name: string }[];
};
type Friends = { code: string; friends: Player[]; pending: Player[]; invites: { code: string; name: string }[] };
type Seat = { code: string; guestToken?: string };

const figures: Record<string, string> = {
  line: "Línea", cuadrito: "Cuadrito", esquinas: "Cuatro esquinas", pocito: "Pocito", full_board: "Tabla llena",
};

export default function FamilyTable({ embedded = false }: { embedded?: boolean } = {}) {
  const { getAccessToken, localAccess, userId } = useCampaignAuth();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [seat, setSeat] = useState<Seat>();
  const [room, setRoom] = useState<Room>();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [invited, setInvited] = useState(false);
  const [figure, setFigure] = useState("line");
  const [pocito, setPocito] = useState(0);
  const [guestCount, setGuestCount] = useState(1);
  const [friends, setFriends] = useState<Friends>();
  const [friendCode, setFriendCode] = useState("");
  const [personal, setPersonal] = useState<Board[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [names, setNames] = useState<Record<number, string>>({});
  const [catalogReady, setCatalogReady] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [voice, setVoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const activeAction = useRef(false);
  const actionVersion = useRef(0);
  const lastPregon = useRef("");
  const signedIn = Boolean(userId);

  const api = useCallback(async <T,>(path: string, method = "GET", body?: unknown, guestToken?: string) => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (guestToken) headers["X-Online-Guest"] = guestToken;
    else {
      const token = await getAccessToken();
      if (token) headers.Authorization = `Bearer ${token}`;
      else if (localAccess && userId === "local:campaign-player") headers["X-Dev-User"] = userId;
    }
    const response = await fetch(`${API_BASE}${path}`, {
      method, headers, cache: "no-store",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(typeof data?.detail === "string" ? data.detail : "No se pudo completar la acción.");
    return data as T;
  }, [getAccessToken, localAccess, userId]);

  useEffect(() => {
    const invite = new URLSearchParams(location.search).get("mesa")?.toUpperCase() ?? "";
    setCode(invite);
    setInvited(Boolean(invite));
    try {
      const stored = sessionStorage.getItem("axolotto-family-seat");
      const saved = stored ? JSON.parse(stored) as Seat : undefined;
      if (saved?.code && (!invite || invite === saved.code)) setSeat(saved);
    } catch { /* Browser storage is optional. */ }
    let active = true;
    api<{ enabled: boolean; catalog?: { number: number; name: string }[] }>("/online/capability").then(result => {
      if (active) {
        setEnabled(result.enabled === true);
        if (result.catalog) setNames(Object.fromEntries(result.catalog.map(card => [card.number, card.name])));
      }
    }).catch(() => { if (active) setEnabled(false); });
    return () => { active = false; };
  }, [api]);

  useEffect(() => {
    if (!signedIn || !enabled || seat?.guestToken) return;
    let active = true;
    api<Bootstrap>("/campaign-journey/bootstrap", "POST").then(data => {
      if (!active) return;
      setPersonal(data.boards);
      setSelected(current => current.length ? current : data.boards.slice(0, 1).map(board => String(board.id)));
      setNames(Object.fromEntries(data.catalog.map(card => [card.number, card.name])));
      setCatalogReady(true);
    }).catch(() => { if (active) setError("No pudimos cargar tus tablas. Vuelve a abrir la mesa para intentar de nuevo."); });
    return () => { active = false; };
  }, [api, enabled, seat?.guestToken, signedIn]);

  const loadFriends = useCallback(async () => {
    setFriends(await api<Friends>("/online/friends"));
  }, [api]);

  useEffect(() => {
    if (enabled && signedIn && !seat?.guestToken) void loadFriends().catch(() => {});
  }, [enabled, signedIn, seat?.guestToken, loadFriends]);

  async function friendAction(path: string, body?: unknown) {
    try {
      await api(path, "POST", body);
      await loadFriends();
      setNotice("Acción completada.");
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  useEffect(() => {
    if (!seat || !enabled) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      if (!seat || !active) return;
      if (!activeAction.current) {
        const version = actionVersion.current;
        try {
          const snapshot = await api<Room>(`/online/rooms/${seat.code}`, "GET", undefined, seat.guestToken);
          if (active && version === actionVersion.current) {
            setRoom(snapshot);
            setNotice("");
          }
        } catch {
          if (active) setNotice("No pudimos conectar con la mesa. Volveremos a intentar.");
        }
      }
      if (active) timer = setTimeout(refresh, 500);
    }
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [api, enabled, seat]);

  const current = room?.called.at(-1);
  const pregonKey = room && current ? `${room.code}:${room.round}:${room.called.length}` : "";
  const interval = room?.interval_ms;
  useEffect(() => {
    if (pregonKey === lastPregon.current) return;
    lastPregon.current = pregonKey;
    if (voice && current) playPregon(current, interval ? interval / 1000 : undefined);
  }, [current, interval, pregonKey, voice]);
  useEffect(() => () => stopPregon(), []);

  function saveSeat(value?: Seat) {
    setSeat(value);
    try {
      if (value) sessionStorage.setItem("axolotto-family-seat", JSON.stringify(value));
      else sessionStorage.removeItem("axolotto-family-seat");
    } catch { /* The current seat still works in memory. */ }
  }

  async function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const mode = submitter instanceof HTMLButtonElement ? submitter.value : "join";
    const joining = mode === "join";
    const normalized = code.trim().toUpperCase();
    if (joining && !/^[A-Z0-9]{4,12}$/.test(normalized)) return setError("Escribe el código de la mesa.");
    if (!name.trim() || activeAction.current) return;
    activeAction.current = true;
    actionVersion.current += 1;
    setBusy(true);
    setError("");
    try {
      const nickname = name.trim();
      const result = mode === "queue"
        ? await api<Room>("/online/queue", "POST", { name: nickname, board_ids: selected, pattern: "line" })
        : await api<Room>(joining ? `/online/rooms/${normalized}/join` : "/online/rooms", "POST",
            joining ? { name: nickname } : { name: nickname, pattern: figure, pocito });
      setRoom(result);
      saveSeat({ code: result.code, guestToken: result.guest_token });
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      activeAction.current = false;
      setBusy(false);
    }
  }

  async function act(action: string, extra = {}) {
    if (!room || !seat || activeAction.current) return;
    activeAction.current = true;
    actionVersion.current += 1;
    setBusy(true);
    setError("");
    try {
      const snapshot = await api<Room>(`/online/rooms/${seat.code}/actions`, "POST",
        { action, round: room.round, request_id: crypto.randomUUID(), ...extra }, seat.guestToken);
      if (action === "leave") {
        saveSeat();
        setRoom(undefined);
      } else setRoom(snapshot);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      activeAction.current = false;
      setBusy(false);
    }
  }

  async function share() {
    if (!room) return;
    const invite = new URL("/play/campaign/online", location.origin);
    invite.searchParams.set("mesa", room.code);
    try {
      if (navigator.share) await navigator.share({ title: "Mesa familiar de Axolotto", url: invite.href });
      else {
        await navigator.clipboard.writeText(invite.href);
        setNotice("Enlace copiado.");
      }
    } catch {
      setError(`Puedes compartir el código ${room.code}.`);
    }
  }

  const host = room?.host === room?.me;
  const player = room?.players.find(item => item.id === room.me);
  const betweenRounds = room?.status === "finished" || (room?.status === "waiting" && room.round > 1);
  const nextRoundSeconds = Math.ceil((room?.waiting_ms ?? 0) / 1000);
  const playing = room?.status === "playing" || room?.status === "claiming";
  const Container = embedded ? "section" : "main";
  const Title = embedded ? "h2" : "h1";
  return (
    <Container className={`family-table${embedded ? " family-table--embedded" : ""}`} aria-labelledby="online-title">
      <header className="family-header">
        {!embedded && <a href="/play/campaign">Volver a la aventura</a>}
        <button type="button" aria-pressed={voice} onClick={() => { if (voice) stopPregon(); else playPregon(current ?? 55); setVoice(!voice); }}>
          Voz {voice ? "activada" : "desactivada"}
        </button>
      </header>
      <div className={room ? "family-title" : "family-title family-title--lobby"}>
        <p className="family-title-brand">Axolotto · Festival Lunar</p>
        <Title id="online-title">{room?.public ? "Partida rápida" : "Lotería online"}</Title>
        {!room && <p>Juega lotería con tus tablas y comparte la mesa.</p>}
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {enabled === null && <p role="status">Consultando disponibilidad…</p>}
      {enabled === false && <p>Las mesas familiares aún no están disponibles.</p>}
      {enabled && !room && seat && (
        <section>
          <p role="status">Reconectando a la mesa {seat.code}…</p>
          <button onClick={() => { saveSeat(); setNotice(""); }}>Volver al inicio de Online</button>
        </section>
      )}
      {enabled && !room && !seat && (
        <form className="family-panel" onSubmit={enter}>
          <label>Tu nombre <input autoComplete="nickname" maxLength={32} required value={name} onChange={e => setName(e.target.value)} /></label>
          <label>Código de mesa <input autoComplete="off" maxLength={12} value={code} onChange={e => setCode(e.target.value.toUpperCase())} /></label>
          <button type="submit" value="join" disabled={busy}>Unirme a la mesa</button>
          {!invited && <>
            <fieldset>
              <legend>Mesa familiar</legend>
              <label>Figura <select value={figure} onChange={e => setFigure(e.target.value)}>
                {Object.entries(figures).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
              </select></label>
              <label>Gran Pocito <select value={pocito} onChange={e => setPocito(Number(e.target.value))}>
                <option value={0}>Desactivado</option><option value={5}>Cada 5 rondas</option><option value={10}>Cada 10 rondas</option>
              </select></label>
              <button type="submit" value="create" disabled={busy}>Crear mesa</button>
            </fieldset>
            {signedIn && catalogReady && <fieldset>
              <legend>Partida rápida · Línea</legend>
              {personal.map(board => <label key={board.id}><input type="checkbox" checked={selected.includes(String(board.id))}
                onChange={e => setSelected(value => e.target.checked ? [...value, String(board.id)] : value.filter(id => id !== String(board.id)))} /> {board.name}</label>)}
              <button type="submit" value="queue" disabled={busy || !selected.length}>Buscar partida</button>
            </fieldset>}
          </>}
        </form>
      )}
      {enabled && signedIn && !room && !seat && friends && <section className="family-panel">
        <h2>Amigos e invitaciones</h2>
        <p>Tu código de amistad es <strong>{friends.code}</strong></p>
        <button type="button" onClick={() => loadFriends().catch(() => setError("No pudimos actualizar tu lista."))}>Actualizar lista</button>
        <form onSubmit={event => { event.preventDefault(); void friendAction("/online/friends/request", { code: friendCode.trim() }); }}>
          <label>Código de amistad <input maxLength={32} required value={friendCode} onChange={event => setFriendCode(event.target.value)} /></label>
          <button type="submit">Enviar solicitud</button>
        </form>
        {friends.pending.map(item => <p key={item.id}>{item.name} <button onClick={() => friendAction(`/online/friends/${encodeURIComponent(item.id)}/accept`)}>Aceptar solicitud</button></p>)}
        {friends.invites.map(invite => <p key={invite.code}>{invite.name} <button onClick={() => { setCode(invite.code); setInvited(true); }}>Usar invitación</button></p>)}
        {friends.friends.length > 0 && <ul aria-label="Amigos">{friends.friends.map(item => <li key={item.id}>{item.name}</li>)}</ul>}
      </section>}
      {enabled && room && <>
        <section className="family-panel">
          <div className="family-header">
            <strong>{room.public ? "Mesa pública" : `Mesa ${room.code}`}</strong>
            {!room.public && <button onClick={share}>Compartir invitación</button>}
          </div>
          <h2>{room.is_grand ? "El Gran Pocito · Tabla llena" : figures[room.pattern] ?? room.pattern}</h2>
          <p>Ronda {room.round}{room.pocito > 0 && !room.is_grand ? ` · Gran Pocito cada ${room.pocito} rondas` : ""}</p>
          <ul className="family-players" aria-label="Marcador de la mesa">{room.players.map(item => (
            <li key={item.id}>{item.name}{item.bot && " · IA"}{item.id === room.host ? " · anfitrión" : ""} · {item.wins} puntos{item.board_count > 0 ? ` · ${item.board_count} tablas` : ""} {room.status === "waiting" && (item.ready ? "· listo" : "")}</li>
          ))}</ul>
        </section>
        {betweenRounds && <aside className="family-ad-preview" aria-label="Anuncio simulado">
          <small>Publicidad · Simulación</small>
          <strong>Un nuevo estilo para tu Axolotito</strong>
        </aside>}
        {room.status === "waiting" && <section className="family-panel">
          {room.round > 1 && <h2>Preparar la siguiente ronda</h2>}
          {room.public && room.round > 1 && <div className="family-round-countdown">
            <p role="status">{nextRoundSeconds > 0 ? "La siguiente ronda empieza en" : "Iniciando ronda…"}</p>
            <strong role="timer" aria-label="Segundos para la siguiente ronda">{nextRoundSeconds} s</strong>
            <progress aria-label="Espera para la siguiente ronda" value={Math.min(8, nextRoundSeconds)} max={8} />
          </div>}
          {!room.public && host && !seat?.guestToken && friends && friends.friends.length > 0 && <details>
            <summary>Invitar amigos</summary>
            <ul>{friends.friends.map(item => <li key={item.id}>{item.name} <button onClick={() => friendAction(`/online/rooms/${room.code}/invite`, { friend_id: item.id })}>Invitar</button></li>)}</ul>
          </details>}
          {seat?.guestToken || !signedIn ? <label>Tablas de invitado <select value={guestCount} onChange={e => setGuestCount(Number(e.target.value))}>
            {[1, 2, 3, 4].map(n => <option value={n} key={n}>{n}</option>)}
          </select></label> : <fieldset>
            <legend>Elige tus tablas</legend>
            {personal.map(board => <label key={board.id}><input type="checkbox" checked={selected.includes(String(board.id))}
              onChange={e => setSelected(value => e.target.checked ? [...value, String(board.id)] : value.filter(id => id !== String(board.id)))} /> {board.name}</label>)}
            {catalogReady && !personal.length && <a href="/play/campaign">Consigue tu primera tabla en la aventura</a>}
          </fieldset>}
          <button disabled={busy || (signedIn && !seat?.guestToken && !selected.length)} onClick={() => act("ready", seat?.guestToken || !signedIn
            ? { guest_table_count: guestCount } : { board_ids: selected })}>{player?.ready ? "Actualizar mis tablas" : "Estoy listo"}</button>
          {room.public && room.round === 1 && <p role="status">Buscando jugadores… {nextRoundSeconds} s</p>}
          {host && !room.public && <button disabled={busy || room.players.length < 2 || room.players.some(item => !item.ready)} onClick={() => act("start")}>Empezar ronda</button>}
        </section>}
        {playing && <>
          <section className="family-pregon">
            <p aria-live="polite">{room.status === "claiming" ? "Última oportunidad para cantar ¡Buenas!" : current ? names[current] ?? `Carta ${current}` : "Esperando el primer pregón…"}</p>
            {current && <img src={cardArtwork(current)} alt="" width={64} height={86} />}
            <button disabled={busy} onClick={() => act("claim")}>¡Buenas!</button>
          </section>
          <div className="family-boards">{room.boards.map(board => <section className="family-panel" key={board.id}>
            <h3>{board.name}</h3>
            <div className="family-cells">{board.cards.map((card, cell) => {
              const marked = board.marks.includes(cell);
              return <button key={cell} type="button" aria-label={names[card] ?? `Carta ${card}`} aria-pressed={marked}
                disabled={busy || marked} onClick={() => act("mark", { board_id: board.id, cell })}>
                <img src={cardArtwork(card)} alt="" width={60} height={79} />{marked && <span aria-hidden="true">●</span>}
              </button>;
            })}</div>
          </section>)}</div>
        </>}
        {room.status === "finished" && <section className="family-panel">
          <h2>Resultados de la ronda</h2>
          {room.winning_boards?.length ? <ul>{room.winning_boards.map(board => (
            <li key={`${board.player_id}:${board.board_id}`}>{room.players.find(item => item.id === board.player_id)?.name} · {board.name}</li>
          ))}</ul> : <p>{room.winners.length ? [...new Set(room.winners)].map(id => room.players.find(item => item.id === id)?.name).filter(Boolean).join(", ") : "Ronda sin ganadores."}</p>}
          {host ? <button disabled={busy} onClick={() => act("rematch")}>Preparar siguiente ronda</button> : <p>El anfitrión puede preparar la siguiente ronda.</p>}
        </section>}
        {room.status === "closed" ? <button onClick={() => { saveSeat(); setRoom(undefined); }}>Volver a Online</button> :
          <button disabled={busy} onClick={() => act("leave")}>Salir de la mesa</button>}
      </>}
    </Container>
  );
}
