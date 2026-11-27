import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { COSMETICS_CHANGED_EVENT, groupCosmetics, type PlayerCosmetics } from '../services/cosmetics';
import { requireSupabase } from '../services/supabase';

const CosmeticsContext = createContext<Record<string, PlayerCosmetics>>({});

/**
 * Carrega, numa unica leitura, o que cada participante esta usando. Recarrega
 * depois de equipar/remover e quando o app volta para a tela.
 */
export function CosmeticsProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [byUser, setByUser] = useState<Record<string, PlayerCosmetics>>({});

  useEffect(() => {
    if (!enabled) {
      setByUser({});
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        const { data, error } = await requireSupabase().rpc('get_equipped_cosmetics');
        if (error) throw error;
        if (!cancelled) setByUser(groupCosmetics((data || []) as Array<Record<string, unknown>>));
      } catch (err) {
        console.warn('Visual dos participantes não carregado:', err);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };

    void load();
    window.addEventListener(COSMETICS_CHANGED_EVENT, load);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener(COSMETICS_CHANGED_EVENT, load);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled]);

  return <CosmeticsContext.Provider value={byUser}>{children}</CosmeticsContext.Provider>;
}

export function useCosmetics(userId: string | null | undefined): PlayerCosmetics {
  const byUser = useContext(CosmeticsContext);
  return (userId && byUser[userId]) || {};
}
