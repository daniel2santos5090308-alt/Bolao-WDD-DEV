import { useEffect, useState } from 'react';
import * as storage from '../services/storage';

/**
 * Palpites de todos na rodada (get_season_bets). O banco so revela o palpite
 * dos outros depois que o jogo comeca; antes, o placar vem vazio e e ignorado.
 * Carrega so quando a rodada ja tem jogo fechado e recarrega com o carimbo de versao.
 */
export function useRoundBets(roundId: string, dataVersion: number | null | undefined, enabled: boolean): Record<string, BolaoVisibleBet[]> {
  const [byMatch, setByMatch] = useState<Record<string, BolaoVisibleBet[]>>({});

  useEffect(() => {
    if (!enabled || !roundId) {
      setByMatch({});
      return;
    }
    let cancelled = false;
    storage.getVisibleBets({ roundId })
      .then((bets) => {
        if (cancelled) return;
        const grouped: Record<string, BolaoVisibleBet[]> = {};
        bets
          .filter((bet) => bet.scoreHome !== null && bet.scoreAway !== null)
          .forEach((bet) => {
            (grouped[bet.matchId] = grouped[bet.matchId] || []).push(bet);
          });
        setByMatch(grouped);
      })
      .catch((err) => console.warn('Palpites da rodada não carregados:', err));
    return () => {
      cancelled = true;
    };
  }, [roundId, dataVersion, enabled]);

  return byMatch;
}
