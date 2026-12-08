import { useMemo, useState, type FormEvent } from 'react';
import { HelpLink } from './HelpLink';
import {
  countOpenInRound,
  describeOutcome,
  isOpen,
  KIND_HELP,
  KIND_LABELS,
  maxStake,
  STATUS_LABELS,
  validateNewChallenge,
  type Challenge,
  type ChallengeKind
} from '../services/challengeRules';
import { cancelChallenge, createChallenge, respondChallenge } from '../services/challenges';
import { getKickoff } from '../services/matchTime';
import { PlayerName } from './PlayerName';

interface ChallengesPanelProps {
  currentUser: BolaoUser;
  users: BolaoUser[];
  round: BolaoRound | null;
  roundMatches: BolaoMatch[];
  challenges: Challenge[];
  availableBalance: number;
  now: number;
}

const KINDS: ChallengeKind[] = ['round_duel', 'round_first', 'bonus_duel'];

/**
 * "Desafios da rodada" (Fase 11): todos veem os desafios da rodada; o
 * participante cria, aceita, recusa e cancela. A liquidacao e automatica
 * quando o admin processa a rodada.
 */
export function ChallengesPanel({ currentUser, users, round, roundMatches, challenges, availableBalance, now }: ChallengesPanelProps) {
  const isAdmin = currentUser.role === 'admin';
  const [formOpen, setFormOpen] = useState(false);
  const [opponentId, setOpponentId] = useState('');
  const [kind, setKind] = useState<ChallengeKind>('round_duel');
  const [stake, setStake] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const names = useMemo(() => new Map(users.map((user) => [user.id, user.name])), [users]);
  const fullNameOf = (userId: string) => names.get(userId) || (userId === currentUser.id ? currentUser.name : 'Participante');
  const nameOf = (userId: string) => (userId === currentUser.id ? 'Você' : fullNameOf(userId));

  const roundChallenges = useMemo(
    () => (round ? challenges.filter((challenge) => challenge.roundId === round.id) : []),
    [challenges, round]
  );
  const deadline = roundMatches.length ? Math.min(...roundMatches.map((match) => getKickoff(match).getTime())) : null;
  const roundOpen = deadline !== null && deadline > now;
  const roundHasBonus = roundMatches.some((match) => match.isBonus);
  const opponents = users.filter((user) => user.id !== currentUser.id && user.role !== 'admin');
  const cap = maxStake(availableBalance);
  const openInRound = round ? countOpenInRound(challenges, currentUser.id, round.id) : 0;

  async function run(action: () => Promise<void>, okText: string) {
    setBusy(true);
    setFeedback(null);
    try {
      await action();
      setFeedback({ tone: 'ok', text: okText });
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Não foi possível concluir.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!round) return;
    const value = Number(stake);
    const problem = validateNewChallenge({ me: currentUser.id, opponentId, stake: value, availableBalance, openInRound, roundOpen, kind, roundHasBonus });
    if (problem) {
      setFeedback({ tone: 'error', text: problem });
      return;
    }
    await run(async () => {
      await createChallenge({ kind, opponentId, roundId: round.id, stake: value });
      setFormOpen(false);
      setStake('');
    }, `Desafio enviado para ${nameOf(opponentId)}. ${value.toLocaleString('pt-BR')} WDD Coins ficam bloqueadas até a resposta.`);
  }

  if (!round) return null;

  return (
    <section className="panel challenges-panel" aria-label="Desafios da rodada">
      <header className="panel__header">
        <div className="title-help"><h2>Desafios da rodada</h2><HelpLink topic="desafios" label="desafios" /></div>
        {!isAdmin && roundOpen ? (
          <button type="button" className="link-button" onClick={() => { setFormOpen((value) => !value); setFeedback(null); }}>
            {formOpen ? 'Fechar' : 'Desafiar'}
          </button>
        ) : null}
      </header>

      {formOpen && !isAdmin ? (
        <form className="challenge-form" onSubmit={handleCreate}>
          <label className="admin-field">
            <span>Adversário</span>
            <select value={opponentId} onChange={(event) => setOpponentId(event.target.value)} required>
              <option value="">Escolha…</option>
              {opponents.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
            </select>
          </label>
          <label className="admin-field">
            <span>Tipo</span>
            <select value={kind} onChange={(event) => setKind(event.target.value as ChallengeKind)}>
              {KINDS.filter((item) => item !== 'bonus_duel' || roundHasBonus).map((item) => <option key={item} value={item}>{KIND_LABELS[item]}</option>)}
            </select>
            <small>{KIND_HELP[kind]}</small>
          </label>
          <label className="admin-field">
            <span>Valor (WDD Coins)</span>
            <input value={stake} onChange={(event) => setStake(event.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder={cap ? `até ${cap}` : '0'} required />
            <small>Até {cap.toLocaleString('pt-BR')} (30% do seu saldo disponível). O vencedor leva o dobro.</small>
          </label>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Enviando…' : 'Enviar desafio'}</button>
        </form>
      ) : null}

      {feedback ? <div className={`banner banner--${feedback.tone}`} role="status">{feedback.text}</div> : null}

      {roundChallenges.length === 0 ? (
        <p className="empty-row">{roundOpen ? 'Nenhum desafio nesta rodada. Que tal provocar alguém?' : 'Nenhum desafio nesta rodada.'}</p>
      ) : (
        <ul className="challenge-list">
          {roundChallenges.map((challenge) => {
            const iAmOpponent = challenge.opponentId === currentUser.id;
            const iAmChallenger = challenge.challengerId === currentUser.id;
            const outcome = describeOutcome(challenge, nameOf);
            return (
              <li key={challenge.id} className={`challenge-card challenge-card--${challenge.status}${iAmOpponent || iAmChallenger ? ' is-mine' : ''}`}>
                <div className="challenge-card__head">
                  <strong className="challenge-card__players">
                    <PlayerName userId={challenge.challengerId} name={fullNameOf(challenge.challengerId)} label={nameOf(challenge.challengerId)} showTitle={false} />
                    <span className="muted-text">x</span>
                    <PlayerName userId={challenge.opponentId} name={fullNameOf(challenge.opponentId)} label={nameOf(challenge.opponentId)} showTitle={false} />
                  </strong>
                  <span className={`chip ${isOpen(challenge) ? 'chip--open' : 'chip--locked'}`}>{STATUS_LABELS[challenge.status]}</span>
                </div>
                <div className="challenge-card__meta">
                  <span>{KIND_LABELS[challenge.kind]}</span>
                  <span><i className="bi bi-coin" aria-hidden="true" /> {challenge.stake.toLocaleString('pt-BR')}</span>
                </div>
                {outcome ? <p className="challenge-card__outcome">{outcome}</p> : null}
                {challenge.status === 'pending' && iAmOpponent && roundOpen ? (
                  <div className="challenge-card__actions">
                    <button type="button" className="primary-button" disabled={busy}
                      onClick={() => run(() => respondChallenge(challenge.id, true), `Desafio aceito: ${challenge.stake.toLocaleString('pt-BR')} WDD Coins bloqueadas até o fim da rodada.`)}>
                      Aceitar
                    </button>
                    <button type="button" disabled={busy}
                      onClick={() => run(() => respondChallenge(challenge.id, false), 'Desafio recusado.')}>
                      Recusar
                    </button>
                  </div>
                ) : null}
                {challenge.status === 'pending' && iAmChallenger ? (
                  <div className="challenge-card__actions">
                    <button type="button" disabled={busy}
                      onClick={() => run(() => cancelChallenge(challenge.id), 'Desafio cancelado. Suas Coins voltaram.')}>
                      Cancelar desafio
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <p className="table-note">Prazo: até o primeiro jogo da rodada. Limite de 3 desafios abertos por rodada. Resultado automático quando o admin processa a rodada.</p>
    </section>
  );
}
