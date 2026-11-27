import { useCallback, useEffect, useState } from 'react';
import { toAchievement, type Achievement } from '../services/achievementRules';
import { requireSupabase } from '../services/supabase';

/** Conquistas do participante (calculadas no banco, todas as temporadas). */
export function useAchievements(userId: string) {
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!userId) {
      setAchievements([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data, error: rpcError } = await requireSupabase().rpc('get_achievements', { p_user_id: userId });
      if (rpcError) throw rpcError;
      setAchievements(((data || []) as Array<Record<string, unknown>>).map(toAchievement));
    } catch (err) {
      console.error('Erro ao carregar conquistas:', err);
      setError('Não foi possível carregar as conquistas.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  return { achievements, loading, error, reload: load };
}
