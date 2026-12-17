"use client";

import { useCallback, useEffect, useState } from "react";
import type { Api } from "./types";

type Entry = { rank: number; alias: string; levels: number; stars: number; you: boolean };
type Ranking = { visible: boolean; participants: number; entries: Entry[]; your_place: Entry | null };

const endpoint = "/campaign-journey/leaderboard";

export default function CampaignLeaderboard({ api }: { api: Api }) {
  const [ranking, setRanking] = useState<Ranking>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => setRanking(await api<Ranking>(endpoint)), [api]);

  useEffect(() => {
    void refresh().catch(cause => setError(cause.message));
  }, [refresh]);

  async function changeVisibility(visible: boolean) {
    setBusy(true);
    setError("");
    try {
      await api(endpoint, "PUT", { visible });
      setRanking(current => current && ({ ...current, visible }));
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo actualizar tu preferencia.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="campaign-ranking">
    <p>La posición se ordena por niveles ganados y estrellas. Cuenta tu mejor resultado de cada nivel.</p>
    {error && <p role="alert">{error}</p>}
    {ranking ? <>
      <label className="campaign-ranking-opt">
        <input type="checkbox" checked={ranking.visible} disabled={busy}
          onChange={event => void changeVisibility(event.target.checked)} />
        <span>Mostrar mi alias, niveles y estrellas en el ranking</span>
      </label>
      <p>{ranking.participants ? `${ranking.participants} en la clasificación` : "Todavía no hay jugadores clasificados."}</p>
      {ranking.your_place && <p><strong>Tu puesto · {ranking.your_place.rank}</strong></p>}
      {ranking.entries.length > 0 && <table>
        <caption>Primeros 25 puestos</caption>
        <thead><tr><th scope="col">Puesto</th><th scope="col">Alias</th><th scope="col">Niveles</th><th scope="col">★</th></tr></thead>
        <tbody>{ranking.entries.map((entry, index) => <tr key={index} className={entry.you ? "your-entry" : undefined}>
          <td>{entry.rank}</td><th scope="row">{entry.alias}{entry.you && " (tú)"}</th>
          <td>{entry.levels}</td><td>{entry.stars}</td>
        </tr>)}</tbody>
      </table>}
    </> : !error && <p role="status">Cargando la clasificación…</p>}
  </section>;
}
