import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { COSMETICS_CHANGED_EVENT, groupCosmetics, withFavoriteTeams, type PlayerCosmetics } from '../services/cosmetics';
import { requireSupabase } from '../services/supabase';

const CosmeticsContext = createContext<Record<string, PlayerCosmetics>>({});

/**
 * Carrega o que cada participante esta usando e o time do coracao (duas leituras leves). Recarrega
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
        const client = requireSupabase();
        const [equipped, teams] = await Promise.all([client.rpc('get_equipped_cosmetics'), client.rpc('get_favorite_teams')]);
        if (equipped.error) throw equipped.error;
        const grouped = groupCosmetics((equipped.data || []) as Array<Record<string, unknown>>);
        // Time do coracao e opcional: sem a funcao (banco antigo), segue so com os itens.
        const merged = teams.error ? grouped : withFavoriteTeams(grouped, (teams.data || []) as Array<Record<string, unknown>>);
        if (!cancelled) setByUser(merged);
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
