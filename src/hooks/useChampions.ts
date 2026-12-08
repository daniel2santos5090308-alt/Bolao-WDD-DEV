import { useEffect, useState } from 'react';
import { groupChampions, type ChampionSeason } from '../services/champions';
import { requireSupabase } from '../services/supabase';

/** Galeria de campeoes; [] se ainda nao houver (ou se a tabela nao existir no banco). */
export function useChampions(dataVersion: number | null | undefined) {
  const [champions, setChampions] = useState<ChampionSeason[]>([]);

  useEffect(() => {
    if (dataVersion === undefined) return;
    let cancelled = false;
    const client = requireSupabase();
    Promise.all([
      client.from('season_champions').select('season_key, position, user_id, player_name, points, exact_hits, near_misses, bets_count'),
      client.from('seasons').select('key, name')
    ])
      .then(([champ, seasons]) => {
        if (cancelled) return;
        if (champ.error) { setChampions([]); return; }
        setChampions(groupChampions(champ.data || [], seasons.data || []));
      })
      .catch(() => { if (!cancelled) setChampions([]); });
    return () => { cancelled = true; };
  }, [dataVersion]);

  return champions;
}
