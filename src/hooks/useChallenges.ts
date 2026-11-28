import { useCallback, useEffect, useState } from 'react';
import type { Challenge } from '../services/challengeRules';
import { CHALLENGES_CHANGED_EVENT, countPendingForMe, listChallenges } from '../services/challenges';

/**
 * Desafios da temporada. Recarrega quando o carimbo de versao muda (alguem
 * criou, respondeu ou a rodada foi processada) e depois das minhas acoes.
 */
export function useChallenges(seasonKey: string, dataVersion: number | null | undefined) {
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!seasonKey) return;
    setLoading(true);
    setError('');
    try {
      setChallenges(await listChallenges(seasonKey));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar os desafios.');
    } finally {
      setLoading(false);
    }
  }, [seasonKey]);

  useEffect(() => {
    void load();
  }, [load, dataVersion]);

  useEffect(() => {
    const onChange = () => { void load(); };
    window.addEventListener(CHALLENGES_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(CHALLENGES_CHANGED_EVENT, onChange);
  }, [load]);

  return { challenges, loading, error, reload: load };
}

/**
 * Quantos desafios esperam a minha resposta (aviso no menu). Consulta leve:
 * ao abrir, ao voltar para o app e depois das acoes de desafio.
 */
export function useChallengeInbox(userId: string, seasonKey: string): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!userId || !seasonKey) {
      setCount(0);
      return;
    }
    let cancelled = false;
    const refresh = async () => {
      const next = await countPendingForMe(userId, seasonKey);
      if (!cancelled) setCount(next);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };

    void refresh();
    window.addEventListener(CHALLENGES_CHANGED_EVENT, refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener(CHALLENGES_CHANGED_EVENT, refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId, seasonKey]);

  return count;
}
