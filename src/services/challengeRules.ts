/**
 * Desafios (Fase 11): regras puras, sem banco. As mesmas regras valem no banco
 * (create_challenge / respond_challenge); aqui servem para orientar a tela.
 */

export type ChallengeKind = 'round_duel' | 'round_first' | 'bonus_duel';
export type ChallengeStatus = 'pending' | 'accepted' | 'declined' | 'canceled' | 'expired' | 'settled' | 'void';

export interface Challenge {
  id: string;
  seasonKey: string;
  roundId: string;
  kind: ChallengeKind;
  challengerId: string;
  opponentId: string;
  stake: number;
  matchId: string | null;
  status: ChallengeStatus;
  winnerId: string | null;
  result: Record<string, unknown>;
  createdAt: string;
}

export const STAKE_CAP_RATIO = 0.3;
export const MAX_OPEN_PER_ROUND = 3;

export const KIND_LABELS: Record<ChallengeKind, string> = {
  round_duel: 'Duelo da rodada',
  round_first: 'Termino em 1º',
  bonus_duel: 'Duelo no jogo bônus'
};

export const KIND_HELP: Record<ChallengeKind, string> = {
  round_duel: 'Quem fizer mais pontos na rodada leva. Empate devolve as Coins.',
  round_first: 'Você aposta que termina a rodada em 1º (1º dividido vale). O outro fica com o contra.',
  bonus_duel: 'Quem chegar mais perto do placar do jogo bônus leva. Empate devolve as Coins.'
};

export const STATUS_LABELS: Record<ChallengeStatus, string> = {
  pending: 'Aguardando resposta',
  accepted: 'Valendo',
  declined: 'Recusado',
  canceled: 'Cancelado',
  expired: 'Expirado',
  settled: 'Encerrado',
  void: 'Empate: devolvido'
};

export function toChallenge(row: Record<string, unknown>): Challenge {
  return {
    id: String(row.id ?? ''),
    seasonKey: String(row.season_key ?? ''),
    roundId: String(row.round_id ?? ''),
    kind: String(row.kind ?? 'round_duel') as ChallengeKind,
    challengerId: String(row.challenger_id ?? ''),
    opponentId: String(row.opponent_id ?? ''),
    stake: Number(row.stake ?? 0),
    matchId: row.match_id ? String(row.match_id) : null,
    status: String(row.status ?? 'pending') as ChallengeStatus,
    winnerId: row.winner_id ? String(row.winner_id) : null,
    result: (row.result && typeof row.result === 'object' ? row.result : {}) as Record<string, unknown>,
    createdAt: String(row.created_at ?? '')
  };
}

/** Maior valor permitido: 30% do saldo disponivel, arredondado para baixo. */
export function maxStake(availableBalance: number): number {
  return Math.max(0, Math.floor(availableBalance * STAKE_CAP_RATIO));
}

export function isOpen(challenge: Challenge): boolean {
  return challenge.status === 'pending' || challenge.status === 'accepted';
}

/** Desafios abertos (pendentes ou aceitos) em que a pessoa esta, na rodada. */
export function countOpenInRound(challenges: Challenge[], userId: string, roundId: string): number {
  return challenges.filter((challenge) => challenge.roundId === roundId && isOpen(challenge)
    && (challenge.challengerId === userId || challenge.opponentId === userId)).length;
}

/** Desafios esperando a MINHA resposta. */
export function pendingForMe(challenges: Challenge[], userId: string): Challenge[] {
  return challenges.filter((challenge) => challenge.status === 'pending' && challenge.opponentId === userId);
}

/** Mensagem de erro em portugues, ou '' quando pode criar. */
export function validateNewChallenge(input: {
  me: string;
  opponentId: string;
  stake: number;
  availableBalance: number;
  openInRound: number;
  roundOpen: boolean;
  kind: ChallengeKind;
  roundHasBonus: boolean;
}): string {
  if (!input.roundOpen) return 'Desafios desta rodada já fecharam (o primeiro jogo começou).';
  if (!input.opponentId) return 'Escolha quem você quer desafiar.';
  if (input.opponentId === input.me) return 'Escolha outro participante.';
  if (input.kind === 'bonus_duel' && !input.roundHasBonus) return 'Esta rodada não tem jogo bônus.';
  if (!Number.isInteger(input.stake) || input.stake <= 0) return 'Informe um valor inteiro maior que zero.';
  const cap = maxStake(input.availableBalance);
  if (input.stake > cap) return `Valor acima do limite: até 30% do saldo disponível (${cap.toLocaleString('pt-BR')} WDD Coins).`;
  if (input.openInRound >= MAX_OPEN_PER_ROUND) return `Limite de ${MAX_OPEN_PER_ROUND} desafios abertos por rodada.`;
  return '';
}

/** Frase do resultado, para quem olha o desafio encerrado. */
export function describeOutcome(challenge: Challenge, nameOf: (userId: string) => string): string {
  if (challenge.status === 'void') return 'Empate: as Coins voltaram para os dois.';
  if (challenge.status === 'expired') return 'Ninguém respondeu a tempo: as Coins voltaram.';
  if (challenge.status === 'declined') return 'Recusado: as Coins voltaram.';
  if (challenge.status === 'canceled') return 'Cancelado por quem criou.';
  if (challenge.status !== 'settled' || !challenge.winnerId) return '';
  return `${nameOf(challenge.winnerId)} levou ${(challenge.stake * 2).toLocaleString('pt-BR')} WDD Coins.`;
}
