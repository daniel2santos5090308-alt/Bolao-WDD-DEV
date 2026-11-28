/**
 * Destaques da temporada (Fase 15). Regras puras, com os dados que o ranking
 * ja carrega (ranking, historico por rodada e desafios). Cada destaque so
 * aparece quando ha dado; empate mostra todos os empatados.
 */
import type { Challenge } from './challengeRules.ts';

export interface Highlight {
  key: 'top_scorer' | 'bonus_king' | 'efficiency' | 'best_round' | 'rising' | 'challenge_king';
  title: string;
  icon: string;
  userIds: string[];
  value: string;
}

/** Minimo de palpites para entrar no "melhor aproveitamento". */
export function efficiencyThreshold(ranking: RankingItem[]): number {
  const maxBets = Math.max(0, ...ranking.map((item) => item.betsCount));
  return Math.max(5, Math.ceil(maxBets * 0.5));
}

function leaders<T>(items: T[], score: (item: T) => number, idOf: (item: T) => string): { ids: string[]; best: number } {
  const best = Math.max(0, ...items.map(score));
  if (best <= 0) return { ids: [], best: 0 };
  const ids = [...new Set(items.filter((item) => score(item) === best).map(idOf))];
  return { ids, best };
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString('pt-BR')} ${count === 1 ? one : many}`;
}

function decimal(value: number): string {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function computeHighlights(ranking: RankingItem[], history: RankingHistoryRow[], challenges: Challenge[] = []): Highlight[] {
  const result: Highlight[] = [];

  const exact = leaders(ranking, (item) => item.exactHits, (item) => item.id);
  if (exact.ids.length) {
    result.push({ key: 'top_scorer', title: 'Maior cravador', icon: 'bi-bullseye', userIds: exact.ids, value: plural(exact.best, 'cravada', 'cravadas') });
  }

  const bonus = leaders(ranking, (item) => item.bonusHits, (item) => item.id);
  if (bonus.ids.length) {
    result.push({ key: 'bonus_king', title: 'Rei do bônus', icon: 'bi-star-fill', userIds: bonus.ids, value: plural(bonus.best, 'acerto em bônus', 'acertos em bônus') });
  }

  const threshold = efficiencyThreshold(ranking);
  const eligible = ranking.filter((item) => item.betsCount >= threshold && item.points > 0);
  if (eligible.length) {
    const rate = (item: RankingItem) => Math.round((item.points / item.betsCount) * 10) / 10;
    const best = leaders(eligible, rate, (item) => item.id);
    if (best.ids.length) {
      result.push({ key: 'efficiency', title: 'Melhor aproveitamento', icon: 'bi-graph-up-arrow', userIds: best.ids, value: `${decimal(best.best)} pts por palpite` });
    }
  }

  const bestRound = leaders(history, (row) => row.roundPoints, (row) => row.userId);
  if (bestRound.ids.length) {
    const rows = history.filter((row) => row.roundPoints === bestRound.best);
    const rounds = [...new Set(rows.map((row) => row.roundName))];
    result.push({
      key: 'best_round', title: 'Melhor rodada', icon: 'bi-lightning-charge-fill', userIds: bestRound.ids,
      value: `${bestRound.best.toLocaleString('pt-BR')} pts ${rounds.length === 1 ? `na ${rounds[0]}` : 'numa rodada'}`
    });
  }

  const played = [...new Set(history.map((row) => row.roundNumber))].sort((a, b) => a - b);
  if (played.length >= 2) {
    const last = played[played.length - 1];
    const previous = played[played.length - 2];
    const lastName = history.find((row) => row.roundNumber === last)?.roundName || 'última rodada';
    const gains = history
      .filter((row) => row.roundNumber === last)
      .map((row) => {
        const before = history.find((entry) => entry.userId === row.userId && entry.roundNumber === previous);
        return { userId: row.userId, gain: before ? before.position - row.position : 0 };
      });
    const rising = leaders(gains, (item) => item.gain, (item) => item.userId);
    if (rising.ids.length) {
      result.push({ key: 'rising', title: 'Em alta', icon: 'bi-caret-up-fill', userIds: rising.ids, value: `subiu ${plural(rising.best, 'posição', 'posições')} na ${lastName}` });
    }
  }

  const wins = new Map<string, { count: number; coins: number }>();
  challenges.filter((challenge) => challenge.status === 'settled' && challenge.winnerId).forEach((challenge) => {
    const current = wins.get(challenge.winnerId as string) || { count: 0, coins: 0 };
    wins.set(challenge.winnerId as string, { count: current.count + 1, coins: current.coins + challenge.stake });
  });
  const winners = leaders([...wins.entries()], ([, stats]) => stats.count, ([userId]) => userId);
  if (winners.ids.length) {
    const coins = winners.ids.length === 1 ? wins.get(winners.ids[0])?.coins || 0 : 0;
    result.push({
      key: 'challenge_king', title: 'Rei dos desafios', icon: 'bi-trophy-fill', userIds: winners.ids,
      value: `${plural(winners.best, 'desafio vencido', 'desafios vencidos')}${coins ? ` · +${coins.toLocaleString('pt-BR')} WDD Coins` : ''}`
    });
  }

  return result;
}
