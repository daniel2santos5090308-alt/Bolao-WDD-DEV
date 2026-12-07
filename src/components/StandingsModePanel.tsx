import { useCallback, useEffect, useRef, useState } from 'react';
import { requireSupabase } from '../services/supabase';

export type StandingsMode = 'auto' | 'manual';

interface StandingsModePanelProps {
  seasonKey: string;
  seasonName: string;
  onModeLoaded(mode: StandingsMode): void;
  onNotify(text: string): void;
  onFail(text: string): void;
  /** Recarrega os dados (a tabela muda ao voltar para o automatico). */
  onChanged(): Promise<void>;
}

/**
 * Modo da classificacao da temporada: automatica (calculada pelos jogos
 * encerrados, a cada placar) ou manual (cadastro/CSV, como antes).
 */
export function StandingsModePanel({ seasonKey, seasonName, onModeLoaded, onNotify, onFail, onChanged }: StandingsModePanelProps) {
  const [mode, setMode] = useState<StandingsMode | null>(null);
  const [busy, setBusy] = useState(false);
  const loadedRef = useRef(onModeLoaded);
  loadedRef.current = onModeLoaded;

  const load = useCallback(async () => {
    if (!seasonKey) return;
    const { data, error } = await requireSupabase().from('seasons').select('standings_mode').eq('key', seasonKey).maybeSingle();
    if (error) return;
    const next = (data?.standings_mode === 'manual' ? 'manual' : 'auto') as StandingsMode;
    setMode(next);
    loadedRef.current(next);
  }, [seasonKey]);

  useEffect(() => {
    void load();
  }, [load]);

  async function change(next: StandingsMode) {
    const question = next === 'auto'
      ? `Usar a classificação automática em ${seasonName}? A tabela será recalculada agora pelos jogos encerrados e o cadastro manual atual será substituído.`
      : `Passar ${seasonName} para classificação manual? A tabela atual fica como está e deixa de acompanhar os resultados; você atualiza pelo cadastro ou CSV.`;
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      const { error } = await requireSupabase().rpc('set_standings_mode', { p_season_key: seasonKey, p_mode: next });
      if (error) throw new Error(error.message);
      setMode(next);
      loadedRef.current(next);
      onNotify(next === 'auto' ? 'Classificação automática: a tabela acompanha cada resultado.' : 'Classificação manual: atualize pelo cadastro ou CSV.');
      await onChanged();
    } catch (err) {
      onFail(err instanceof Error ? err.message : 'Não foi possível mudar o modo da classificação.');
    } finally {
      setBusy(false);
    }
  }

  if (!mode) return null;

  return (
    <section className="admin-panel standings-mode" aria-label="Modo da classificação">
      <header>
        <div>
          <h2>Classificação {mode === 'auto' ? 'automática' : 'manual'}</h2>
          <p>
            {mode === 'auto'
              ? 'Calculada pelo banco a cada placar lançado, corrigido ou apagado: 3 pontos por vitória, 1 por empate. Desempate: pontos, vitórias, saldo, gols pró e confronto direto.'
              : 'Atualizada pelo cadastro abaixo ou por CSV. Use quando o bolão não tiver todos os jogos do campeonato cadastrados.'}
          </p>
        </div>
        <div className="admin-panel__actions">
          {mode === 'auto'
            ? <button type="button" onClick={() => change('manual')} disabled={busy}>Usar modo manual</button>
            : <button type="button" className="primary-button" onClick={() => change('auto')} disabled={busy}>Usar classificação automática</button>}
        </div>
      </header>
      {mode === 'auto' ? <p className="muted-text standings-mode__note">Para a tabela ficar certa, todos os jogos do campeonato precisam estar cadastrados com resultado (importe a tabela da CBF em Importar jogos).</p> : null}
    </section>
  );
}
