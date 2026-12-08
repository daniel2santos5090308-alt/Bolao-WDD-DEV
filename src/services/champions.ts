/**
 * Galeria de campeoes: podio final de cada temporada encerrada.
 * Modulo puro (sem supabase) para poder ser testado direto.
 */

export interface ChampionEntry {
  position: number;
  userId: string | null;
  name: string;
  points: number;
  exactHits: number;
  nearMisses: number;
  betsCount: number;
}

export interface ChampionSeason {
  seasonKey: string;
  seasonName: string;
  podium: ChampionEntry[];
}

type Row = Record<string, unknown>;

const toNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Agrupa as linhas de season_champions por temporada, da mais recente para a mais antiga. */
export function groupChampions(rows: Row[], seasons: Row[] = []): ChampionSeason[] {
  const names = new Map(seasons.map((season) => [String(season.key), String(season.name || season.key)]));
  const bySeason = new Map<string, ChampionEntry[]>();

  for (const row of rows) {
    const seasonKey = String(row.season_key || '');
    const name = String(row.player_name || '').trim();
    if (!seasonKey || !name) continue;
    const list = bySeason.get(seasonKey) || [];
    list.push({
      position: toNumber(row.position),
      userId: row.user_id ? String(row.user_id) : null,
      name,
      points: toNumber(row.points),
      exactHits: toNumber(row.exact_hits),
      nearMisses: toNumber(row.near_misses),
      betsCount: toNumber(row.bets_count)
    });
    bySeason.set(seasonKey, list);
  }

  return [...bySeason.entries()]
    .sort(([a], [b]) => b.localeCompare(a, 'pt-BR', { numeric: true }))
    .map(([seasonKey, podium]) => ({
      seasonKey,
      seasonName: names.get(seasonKey) || `Temporada ${seasonKey}`,
      podium: podium.sort((a, b) => a.position - b.position || b.points - a.points || a.name.localeCompare(b.name, 'pt-BR'))
    }));
}
