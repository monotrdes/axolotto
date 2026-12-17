"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Archive, ArrowUp, CircleCheck, CircleDot, Clock3, Grid2X2, Layers3, PackageOpen, Star } from "lucide-react";
import { PackRoom, PackReveal, type Pack, type PackCopy, type PackOpening } from "./CampaignPacks";
import CollectionPoster from "./CollectionPoster";
import BoardWorkshop, { luckyBoardName } from "./BoardWorkshop";
import { BOARD_MARKERS, BoardGrid, CardArt, Dialog, MarkerToken, type BoardMarker } from "./CampaignPrimitives";
import type { Api, Axo, Bootstrap, Card } from "./types";
import "./campaign-collection.css";

const COLLECTION_TABS = [
  { label: "Cartas", Icon: Layers3 },
  { label: "Sobrecitos", Icon: PackageOpen },
  { label: "Tablas", Icon: Grid2X2 },
  { label: "Fichas", Icon: CircleDot },
];

type Copy = { fusion_power?: string; finish?: "standard" | "holographic"; id: string; edition_name: string; serial_number: number; status: string; transfer_class: string };
type InventoryCard = { number: number; catalog_item_id: number; name: string; color_family: string; color_hex: string; color_icon: string; total: number; available: number; locked: number; discovered: boolean; copies: Copy[] };
const FUSION_COPIES = 5;

function freeStandardCopies(card: InventoryCard) {
  return card.copies.filter(copy => copy.status === "available" && copy.finish !== "holographic").length;
}

type SealedBoard = { id: string; player_board_id: number; name: string; status: string; origin: string; identity_numbers: number[]; copy_ids: string[]; games_played: number; games_won: number; games_lost?: number };
const OUTCOME_LABELS: Record<string, string> = {
  victory: "Victoria", defeat: "Derrota", participation: "Participación", abandoned: "Abandono",
};
type BoardStats = SealedBoard & {
  online?: { games_played: number; games_won: number; games_lost: number; games_participated: number };
  games_lost: number;
  games_abandoned: number;
  games_participated: number;
  historical_games: number;
  salinity: string;
  recent_results: { outcome: string; level_id: number; finished_at: string }[];
  card_stats: { card_id: number; marked: number; in_winning_pattern: number }[];
};
type Season = { id: string; name: string; status: string; total_supply: number; issued_supply: number; remaining_supply: number };
type PhysicalEligibility = { eligible: boolean; discovered: number; required: number; commerce_enabled: boolean; message: string };
type CoinBalance = { balance: number; pack_cost: number; purchasable: boolean; notice: string };
type Inventory = { cards: InventoryCard[]; discovered: number; packs: Pack[]; boards: SealedBoard[]; loadout: string[]; seasons: Season[]; physical: PhysicalEligibility; coins: CoinBalance };

export default function CampaignCollection({ data, api, refresh, initialTab = "Cartas", focusPack, companion, effects = false, marker = "cap", onMarker, onReturnToMap }: { initialTab?: string; focusPack?: string; data: Bootstrap; api: Api; refresh: () => Promise<unknown>; companion?: Axo; effects?: boolean; marker?: BoardMarker; onMarker?: (marker: BoardMarker) => void; onReturnToMap?: () => void }) {
  const [tab, setTab] = useState(initialTab);
  const [cardsView, setCardsView] = useState<"album" | "poster">("album");
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [slots, setSlots] = useState<(string | null)[]>(() => Array(16).fill(null));
  const sealRequest = useRef<{ signature: string; requestId: string } | null>(null);
  const [workshopOpen, setWorkshopOpen] = useState(false);
  const selectedCopies = slots.filter((copy): copy is string => copy !== null);
  const [boardName, setBoardName] = useState(() => luckyBoardName());
  const [selectedPack, setSelectedPack] = useState<Pack | null>(null);
  const focused = useRef(false);
  useEffect(() => {
    const pack = inventory?.packs.find(item => item.id === focusPack && item.status === "sealed");
    if (pack && !focused.current) {
      focused.current = true;
      setSelectedPack(pack);
    }
  }, [focusPack, inventory]);
  const [opening, setOpening] = useState<PackOpening | null>(null);
  const [boardView, setBoardView] = useState<"Activas" | "Favoritas" | "Archivadas">("Activas");
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("campaign-board-favorites") ?? "[]");
      return Array.isArray(saved) ? saved.filter(id => typeof id === "string") : [];
    } catch { return []; }
  });
  const [confirmArchive, setConfirmArchive] = useState<SealedBoard | null>(null);
  const [fusion, setFusion] = useState<{ card: InventoryCard; requestId: string } | null>(null);
  const [stats, setStats] = useState<BoardStats | null>(null);
  const [notice, setNotice] = useState("");
  const [albumQuery, setAlbumQuery] = useState("");
  const [albumScrolled, setAlbumScrolled] = useState(false);
  const albumStart = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = albumStart.current;
    if (tab !== "Cartas" || !target) return;
    const observer = new IntersectionObserver(([entry]) => {
      setAlbumScrolled(!entry.isIntersecting && entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0));
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [tab, inventory]);

  function returnToAlbumStart() {
    albumStart.current?.focus({ preventScroll: true });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    albumStart.current?.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "start" });
  }
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setInventory(await api<Inventory>("/campaign-journey/collection-v2")); }, [api]);
  useEffect(() => { void load().catch(cause => setError(cause instanceof Error ? cause.message : "No se pudo abrir la colección.")); }, [load]);
  const available = useMemo(() => inventory?.cards.flatMap(card => card.copies.filter(copy => copy.status === "available").map(copy => ({ ...copy, card }))) ?? [], [inventory]);
  const sealedPacks = inventory?.packs.filter(pack => pack.status === "sealed") ?? [];
  const openedCount = inventory?.packs.filter(pack => pack.status === "opened").length ?? 0;
  const cardFor = (number: number): Card | undefined => data.catalog.find(card => card.number === number);
  async function openPack(pack: Pack) {
    if (busy || !inventory) return;
    setBusy(true);
    setError("");
    try {
      const known = new Set(inventory.cards.filter(card => card.discovered).map(card => card.number));
      const result = await api<{ copies: PackCopy[] }>(`/campaign-journey/packs/${pack.id}/open`, "POST");
      const copies = result.copies.map(copy => {
        const isNew = !known.has(copy.identity_number);
        known.add(copy.identity_number);
        return { ...copy, isNew };
      });
      setOpening({ stage: "revealing", index: 0, copies });
      await load();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo abrir el sobrecito.");
    } finally { setBusy(false); }
  }
  function advanceOpening() {
    setOpening(current => !current ? null : current.index + 1 < current.copies.length
      ? { ...current, index: current.index + 1 } : { ...current, stage: "summary" });
  }
  async function buyPack() { if (busy) return; setBusy(true); setError(""); try { await api("/campaign-journey/packs/buy/base", "POST", { request_id: crypto.randomUUID() }); await load(); setTab("Sobrecitos"); } catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudo obtener el sobrecito."); } finally { setBusy(false); } }
  async function sealBoard() {
    const availableIds = new Set(available.map(entry => entry.id));
    if (selectedCopies.length !== 16 || !selectedCopies.every(id => availableIds.has(id)) || busy) return;
    setBusy(true);
    setError("");
    try {
      const signature = JSON.stringify([boardName.trim(), selectedCopies]);
      if (sealRequest.current?.signature !== signature) {
        sealRequest.current = { signature, requestId: crypto.randomUUID() };
      }
      await api("/campaign-journey/sealed-boards", "POST", { request_id: sealRequest.current.requestId, name: boardName.trim(), copy_ids: selectedCopies });
      sealRequest.current = null;
      setWorkshopOpen(false);
      setBoardView("Activas");
      setSlots(Array(16).fill(null));
      setBoardName(luckyBoardName(boardName));
      await load();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar la tabla.");
    } finally {
      setBusy(false);
    }
  }
  function toggleFavorite(id: string) {
    const next = favorites.includes(id) ? favorites.filter(value => value !== id) : [...favorites, id];
    setFavorites(next);
    try { localStorage.setItem("campaign-board-favorites", JSON.stringify(next)); } catch { /* Keep favorites for this session. */ }
  }

  async function updateBoard(board: SealedBoard, action: "archive" | "restore") {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(`/campaign-journey/sealed-boards/${board.id}/${action}`, "POST");
      setConfirmArchive(null);
      setNotice(action === "archive" ? "Tabla archivada." : "Tabla reactivada.");
      await load();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo actualizar la tabla.");
    } finally { setBusy(false); }
  }

  async function openStats(board: SealedBoard) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setStats(await api<BoardStats>(`/campaign-journey/sealed-boards/${board.id}/stats`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo consultar el historial.");
    } finally { setBusy(false); }
  }

  async function fuseCard() {
    if (busy || !fusion) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("/campaign-journey/cards/fuse", "POST", {
        identity_number: fusion.card.number, request_id: fusion.requestId,
      });
      setNotice(`Obtuviste una copia holográfica de ${fusion.card.name}.`);
      setFusion(null);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo completar la fusión.");
    } finally { setBusy(false); }
  }

  const copiesById = new Map(inventory?.cards.flatMap(card => card.copies.map(copy => [copy.id, copy] as const)));
  const visibleBoards = (inventory?.boards ?? []).filter(board =>
    boardView === "Archivadas" ? board.status !== "active"
      : board.status === "active" && (boardView === "Activas" || favorites.includes(board.id))
  );
  return <section className="journey-section campaign-collection-v2">
    <h1>Tu colección</h1>
    <div className="collection-tabs" role="group" aria-label="Secciones de colección">
      {COLLECTION_TABS.map(({ label, Icon }) => <button type="button" key={label} aria-pressed={tab === label}
        className={tab === label ? "primary" : ""} onClick={() => { setAlbumScrolled(false); setTab(label); }}>
        <Icon size={19} aria-hidden="true" /><span>{label}</span>
      </button>)}
    </div>
    {error && <p role="alert" className="journey-error">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {tab === "Fichas" && <section className="collection-markers">
      <h2>Fichas de lotería</h2>
      <div className="collection-marker-equipped">
        <div className="collection-marker-card"><CardArt card={cardFor(1)} /><MarkerToken marker={marker} /></div>
        <p><strong>{BOARD_MARKERS.find(item => item.id === marker)?.name}</strong><br />Así se ve tu ficha sobre una carta.</p>
      </div>
      <div className="board-marker-picker">
        {BOARD_MARKERS.map(item => {
          const locked = item.wins > data.campaign.highest_completed_level;
          return <button type="button" key={item.id} disabled={locked} aria-pressed={marker === item.id} onClick={() => onMarker?.(item.id)}>
            <MarkerToken marker={item.id} />
            <span>{item.name}<small>{locked ? `${data.campaign.highest_completed_level} de ${item.wins} victorias` : marker === item.id ? "En uso" : "Usar ficha"}</small></span>
          </button>;
        })}
      </div>
    </section>}
    {!inventory ? <p role="status">Ordenando tu álbum…</p> : <>{inventory.packs.some(pack => pack.status === "sealed") && <button className="collection-pack-banner" onClick={() => setTab("Sobrecitos")}><strong>¡Tienes sobrecitos por abrir!</strong><span>{inventory.packs.filter(pack => pack.status === "sealed").length} esperan en tu colección →</span></button>}
      {tab === "Cartas" && <>
        <div className="album-progress collection-album-start" tabIndex={-1} ref={albumStart}>
          <label htmlFor="album-progress">Cartas descubiertas <strong>{inventory.discovered}/54</strong></label>
          <progress id="album-progress" value={inventory.discovered} max={54} />
        </div>
        <div className="collection-view-switch" role="group" aria-label="Vista de cartas">
          <button type="button" aria-pressed={cardsView === "album"} onClick={() => setCardsView("album")}>Álbum</button>
          <button type="button" aria-pressed={cardsView === "poster"} onClick={() => setCardsView("poster")}>Póster</button>
        </div>
        <details className="collection-family-guide">
          <summary>¿Qué significan los símbolos y números?</summary>
          <p>Cada símbolo y color identifica la familia de una carta.</p>
          <ul className="collection-family-list">
            {[...new Map(inventory.cards.map(card => [card.color_family, card])).values()].map(family =>
              <li key={family.color_family}><span style={{ borderColor: family.color_hex }} aria-hidden="true">{family.color_icon}</span>{family.color_family}</li>)}
          </ul>
          <p><strong>Total</strong> son todas tus copias. Las <strong>libres</strong> sirven para armar o fusionar. <strong>En tablas</strong> son las copias reservadas.</p>
        </details>
        {albumScrolled && <button className="collection-back-top" type="button" onClick={returnToAlbumStart}>
          <ArrowUp size={20} aria-hidden="true" /> Subir
        </button>}
        {cardsView === "poster" ? <CollectionPoster cards={inventory.cards} cardFor={cardFor} /> : <><label className="collection-card-search">Buscar carta <input type="search" value={albumQuery} onChange={event => setAlbumQuery(event.target.value)} /></label><div className="journey-album">
          {inventory.cards.filter(item => item.name.toLocaleLowerCase("es").includes(albumQuery.trim().toLocaleLowerCase("es"))).map(item => {
            const holographic = item.copies.some(copy => copy.finish === "holographic");
            return (
              <article key={item.number} className={`collection-card ${item.discovered ? "" : "unowned"}`}
                style={{ "--card-family": item.color_hex } as CSSProperties}>
                <div className="collection-color" aria-label={`Familia ${item.color_family}`}>
                  <span aria-hidden="true">{item.color_icon}</span>
                </div>
                <div className={holographic ? "holo-card" : undefined}>
                  <CardArt card={cardFor(item.number)} />
                </div>
                {holographic && <small className="album-holo">✦ Holográfica</small>}
                <dl className="copy-counts" aria-label="Copias de esta carta">
                  <div><dt>Total</dt><dd><Layers3 aria-hidden="true" />{item.total}</dd></div>
                  <div><dt>Libres</dt><dd><CircleCheck aria-hidden="true" />{item.available}</dd></div>
                  <div><dt>En tablas</dt><dd><Grid2X2 aria-hidden="true" />{item.locked}</dd></div>
                </dl>
                {freeStandardCopies(item) >= FUSION_COPIES && <button type="button" disabled={busy}
                  aria-label={`Crear holográfica de ${item.name}`}
                  onClick={() => { setError(""); setFusion({ card: item, requestId: crypto.randomUUID() }); }}>
                  Crear holográfica
                </button>}
              </article>
            );
          })}
        </div></>}
      </>}
      {tab === "Sobrecitos" && <PackRoom packs={sealedPacks} opened={openedCount} coins={inventory.coins} busy={busy} onBuy={() => void buyPack()} onSelect={pack => { setError(""); setSelectedPack(pack); }} />}
      {tab === "Tablas" && <>
        <button type="button" className="primary" disabled={busy} onClick={() => { setError(""); setWorkshopOpen(true); }}>
          {selectedCopies.length ? "Continuar mi tabla" : "Crear tabla"}
        </button>
        <div className="journey-toolbar" role="group" aria-label="Filtrar tablas">
          {(["Activas", "Favoritas", "Archivadas"] as const).map(view =>
            <button key={view} type="button" aria-pressed={boardView === view} onClick={() => setBoardView(view)}>{view}</button>)}
        </div>
        {!visibleBoards.length && <p>No tienes tablas en esta lista.</p>}
        <div className="journey-board-list">
          {visibleBoards.map(board => {
            const powers = new Set(board.copy_ids.flatMap(id => {
              const power = copiesById.get(id)?.fusion_power;
              return power ? [power === "figure" ? "Resaltar mi figura" : "Buscar carta cantada"] : [];
            }));
            const favorite = favorites.includes(board.id);
            return <article className="journey-panel collection-board-card" key={board.id}>
              <header className="collection-board-heading">
                <div>
                  <h2>{board.name}</h2>
                  {inventory.loadout.includes(board.id) && <small className="collection-board-equipped">En uso</small>}
                </div>
                <div className="collection-board-tools">
                  <button type="button" disabled={busy} aria-label={`Ver historial de ${board.name}`} title="Ver historial" onClick={() => void openStats(board)}><Clock3 aria-hidden="true" size={20} /></button>
                  {board.status === "active" && <button type="button" aria-label={`Favorita: ${board.name}`}
                    title={favorite ? "Quitar de favoritas" : "Marcar como favorita"}
                    aria-pressed={favorite} className="collection-board-star" onClick={() => toggleFavorite(board.id)}>
                    <Star aria-hidden="true" size={20} fill={favorite ? "currentColor" : "none"} />
                  </button>}
                </div>
              </header>
              <BoardGrid board={{ id: board.player_board_id, name: board.name, card_ids: board.identity_numbers.map(number => cardFor(number)?.id ?? 0) }} cards={data.catalog} />
              <dl className="collection-board-stats">
                <div><dt>Partidas</dt><dd>{board.games_played}</dd></div>
                <div><dt>Victorias</dt><dd>{board.games_won}</dd></div>
                <div><dt>Derrotas</dt><dd>{board.games_lost ?? "—"}</dd></div>
              </dl>
              {powers.size > 0 && board.status !== "archived" && <p><strong>Poderes</strong> · {[...powers].join(" · ")}</p>}
              {board.status === "active" && <button type="button" className="collection-board-archive" disabled={busy} onClick={() => { setError(""); setConfirmArchive(board); }}>
                <Archive aria-hidden="true" size={18} /> Archivar
              </button>}
              {board.status === "stored" && <button type="button" disabled={busy} onClick={() => void updateBoard(board, "restore")}>Reactivar tabla</button>}
              {board.status === "archived" && <p>Tabla desmontada. Sus cartas volvieron al álbum.</p>}
            </article>;
          })}
        </div>
      </>}
    </>}
    {workshopOpen && <BoardWorkshop available={available} cardFor={cardFor} slots={slots} setSlots={setSlots}
      name={boardName} setName={setBoardName} busy={busy} error={error} save={() => void sealBoard()}
      onClose={() => setWorkshopOpen(false)} onPacks={() => { setWorkshopOpen(false); setTab("Sobrecitos"); }} />}
    {selectedPack && <PackReveal selected={selectedPack} opening={opening} busy={busy} error={error} cardFor={cardFor}
      onOpen={() => void openPack(selectedPack)} onAdvance={advanceOpening}
      companion={companion} effects={effects}
      onReturnToMap={focusPack === selectedPack.id ? onReturnToMap : undefined}
      onClose={() => { setSelectedPack(null); setOpening(null); setError(""); }} />}
    {confirmArchive && <Dialog title="¿Archivar esta tabla?" onClose={() => { if (!busy) setConfirmArchive(null); }}>
      <p>{confirmArchive.name} conservará sus cartas y su historial. Puedes reactivarla desde Archivadas.</p>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="collection-board-archive" disabled={busy} onClick={() => void updateBoard(confirmArchive, "archive")}>
        <Archive aria-hidden="true" size={18} /> Archivar tabla
      </button>
    </Dialog>}
    {fusion && <Dialog title="Crear una carta holográfica" onClose={() => { if (!busy) setFusion(null); }}>
      <p>Usarás cinco copias normales libres de {fusion.card.name} para obtener una copia holográfica de esa misma carta.</p>
      <p>Poder de tabla: {fusion.card.number === 1 ? "Resaltar mi figura" : "Buscar carta cantada"}. Puedes usar un poder de tabla por partida.</p>
      <p>Copias normales libres: {freeStandardCopies(fusion.card)}</p>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="primary" disabled={busy} onClick={() => void fuseCard()}>{busy ? "Fusionando…" : "Fusionar cinco copias"}</button>
    </Dialog>}
    {stats && <Dialog title={`Historial de ${stats.name}`} onClose={() => setStats(null)}>
      <dl className="collection-board-stats">
        <div><dt>Partidas</dt><dd>{stats.games_played}</dd></div>
        <div><dt>Victorias</dt><dd>{stats.games_won}</dd></div>
        <div><dt>Derrotas</dt><dd>{stats.games_lost}</dd></div>
      </dl>
      <p>{stats.games_participated} participaciones en victorias de otra tabla · {stats.games_abandoned} abandonos</p>
      {stats.online && <>
        <h3>Mesas online</h3>
        <dl className="collection-board-stats">
          <div><dt>Rondas</dt><dd>{stats.online.games_played}</dd></div>
          <div><dt>Victorias</dt><dd>{stats.online.games_won}</dd></div>
          <div><dt>Derrotas</dt><dd>{stats.online.games_lost}</dd></div>
        </dl>
        <p>{stats.online.games_participated} rondas ganadas con otra tabla propia</p>
      </>}
      <p className="collection-salinity"><strong>Salinidad</strong><span>{stats.salinity}</span></p>
      {stats.historical_games > 0 && <p>{stats.historical_games} partidas antiguas con resultado por tabla sin confirmar.</p>}
      {stats.recent_results.length > 0 && <>
        <h3>Últimas partidas</h3>
        <ul>{stats.recent_results.map((result, index) =>
          <li key={`${result.finished_at}-${index}`}>{OUTCOME_LABELS[result.outcome] ?? result.outcome} · {result.level_id > 0 ? `Nivel ${result.level_id}` : "Partida especial"}</li>
        )}</ul>
      </>}
      {stats.card_stats.length > 0 && <details><summary>Cartas marcadas</summary><ul>
        {stats.card_stats.map(card => <li key={card.card_id}>
          {data.catalog.find(item => item.id === card.card_id)?.name ?? "Carta"} · {card.marked} marcas · {card.in_winning_pattern} en figura ganadora
        </li>)}
      </ul></details>}
    </Dialog>}
  </section>;
}
