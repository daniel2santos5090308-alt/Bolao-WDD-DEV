/**
 * Desafios (Fase 11): acesso ao banco. Toda escrita passa pelas funcoes do
 * banco (create_challenge, respond_challenge, cancel_challenge), que conferem
 * prazo, teto de 30% e limite de 3 abertos por rodada.
 */
import { requireSupabase } from './supabase.ts';
import { toChallenge, type Challenge, type ChallengeKind } from './challengeRules.ts';

/** Avisa a carteira do topo e o contador de desafios que algo mudou. */
export const CHALLENGES_CHANGED_EVENT = 'bolao:challenges-changed';
export const WALLET_CHANGED_EVENT = 'bolao:wallet-changed';

export function notifyChallengesChanged(): void {
  window.dispatchEvent(new Event(CHALLENGES_CHANGED_EVENT));
  window.dispatchEvent(new Event(WALLET_CHANGED_EVENT));
}

function messageOf(error: unknown, fallback: string): string {
  const message = error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : '';
  return message || fallback;
}

/** Desafios da temporada, mais novos primeiro. Antes, expira os pendentes vencidos (devolve Coins). */
export async function listChallenges(seasonKey: string): Promise<Challenge[]> {
  if (!seasonKey) return [];
  const client = requireSupabase();
  await client.rpc('expire_overdue_challenges');
  const { data, error } = await client
    .from('coin_challenges')
    .select('id, season_key, round_id, kind, challenger_id, opponent_id, stake, match_id, status, winner_id, result, created_at')
    .eq('season_key', seasonKey)
    .order('created_at', { ascending: false });
  if (error) throw new Error('Não foi possível carregar os desafios.');
  return ((data || []) as Array<Record<string, unknown>>).map(toChallenge);
}

/** Quantos desafios esperam a minha resposta (para o aviso no menu). */
export async function countPendingForMe(userId: string, seasonKey: string): Promise<number> {
  if (!userId || !seasonKey) return 0;
  const { count, error } = await requireSupabase()
    .from('coin_challenges')
    .select('id', { count: 'exact', head: true })
    .eq('season_key', seasonKey)
    .eq('opponent_id', userId)
    .eq('status', 'pending');
  if (error) return 0;
  return count || 0;
}

export async function createChallenge(input: { kind: ChallengeKind; opponentId: string; roundId: string; stake: number }): Promise<void> {
  const { error } = await requireSupabase().rpc('create_challenge', {
    p_kind: input.kind,
    p_opponent_id: input.opponentId,
    p_round_id: input.roundId,
    p_stake: input.stake
  });
  if (error) throw new Error(messageOf(error, 'Não foi possível criar o desafio.'));
  notifyChallengesChanged();
}

export async function respondChallenge(challengeId: string, accept: boolean): Promise<void> {
  const { error } = await requireSupabase().rpc('respond_challenge', { p_challenge_id: challengeId, p_accept: accept });
  if (error) throw new Error(messageOf(error, 'Não foi possível responder ao desafio.'));
  notifyChallengesChanged();
}

export async function cancelChallenge(challengeId: string): Promise<void> {
  const { error } = await requireSupabase().rpc('cancel_challenge', { p_challenge_id: challengeId });
  if (error) throw new Error(messageOf(error, 'Não foi possível cancelar o desafio.'));
  notifyChallengesChanged();
}
