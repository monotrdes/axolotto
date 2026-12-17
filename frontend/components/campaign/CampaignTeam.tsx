import AxolotitoSprite from "./AxolotitoSprite";
import { companionRecipe } from "./AxolotitoEditor";
import { BoardGrid } from "./CampaignPrimitives";
import type { Axo, Bootstrap } from "./types";

const seconds = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 });

function CompanionStats({ companion }: { companion: Axo }) {
  const stats = companion.stat_effects;
  if (!stats) return null;
  const rows = [
    { name: "Tiempo extra por canto", value: "+" + seconds.format(stats.agility_bonus_seconds ?? 0) + " s",
      description: "Se suma al tiempo del nivel en campaña. El reto diario tiene su propio ritmo.", icon: "◷" },
    { name: "Duración del resaltado", value: seconds.format(stats.highlight_seconds ?? 0) + " s",
      description: "Cuánto dura la señal cuando activas Destello o Radar.", icon: "✦" },
    { name: "Usos de ayuda", value: String(stats.aid_charges ?? 0),
      description: "Usos iniciales por partida de ayudas como Destello, Radar y Respiro.", icon: "✚" },
    { name: "Usos de Salvada", value: String(stats.luck_saves ?? 0),
      description: "Si equipas Salvada, puedes marcar una carta que ya se cantó.", icon: "◆" },
  ];
  return (
    <section className="team-stats" aria-label="Habilidades en partida">
      <h2>Habilidades en partida</h2>
      <dl>
        {rows.map(row => <div className="team-stat" key={row.name}>
          <span aria-hidden="true">{row.icon}</span>
          <dt>{row.name}</dt>
          <dd className="team-stat-value">{row.value}</dd>
          <dd className="team-stat-note">{row.description}</dd>
        </div>)}
      </dl>
    </section>
  );
}

export default function CampaignTeam({ data, companion, onSelect, onWardrobe, onWorkshop }: {
  data: Bootstrap;
  companion?: Axo;
  onSelect: (id: number) => void;
  onWardrobe: (id: number) => void;
  onWorkshop: () => void;
}) {
  const slots = data.campaign.player_board_slots;
  const nextMilestone = data.campaign.levels.find(level => [3, 6, 9].includes(level.id) && !level.completed);
  return (
    <section className="journey-section campaign-team" aria-labelledby="team-title">
      <h1 id="team-title">Tu equipo</h1>
      {companion && <>
        <article className="team-companion">
          <div className="team-pond">
            <AxolotitoSprite key={companion.id} recipe={companionRecipe(companion)} className="team-hero-sprite" />
          </div>
          <div className="team-companion-info">
            <p>Compañero activo</p>
            <h2>{companion.name}</h2>
            <span>Nivel {companion.level ?? 1}</span>
            <button type="button" className="team-wardrobe" onClick={() => onWardrobe(companion.id)}>Abrir guardarropa</button>
          </div>
        </article>
        {data.axolotitos.length > 1 && <section className="team-picker" aria-label="Elegir compañero">
          <h2>Elige quién te acompaña</h2>
          <div>{data.axolotitos.map(item =>
            <button type="button" key={item.id} aria-pressed={companion.id === item.id} onClick={() => onSelect(item.id)}>
              <AxolotitoSprite recipe={companionRecipe(item)} animate={false} />
              <span>{item.name}</span>
            </button>)}</div>
        </section>}
        <CompanionStats companion={companion} />
      </>}
      <section className="team-boards" aria-labelledby="team-boards-title">
        <header>
          <div><h2 id="team-boards-title">Tus tablas</h2>
            <p>Puedes llevar {slots} {slots === 1 ? "tabla" : "tablas"} por partida.</p></div>
          <button type="button" onClick={onWorkshop}>Ir al taller</button>
        </header>
        {nextMilestone && <p className="team-next-slot">Gana el nivel {nextMilestone.number} para abrir otro espacio.</p>}
        <div className="team-board-list">
          {data.boards.map(board => <details key={board.id} className="team-board">
            <summary>{board.name}</summary>
            <BoardGrid board={board} cards={data.catalog} />
          </details>)}
        </div>
      </section>
    </section>
  );
}
