import { useMemo, useState } from 'react';
import { HelpLink } from '../components/HelpLink';
import { DetailsModal } from '../components/DetailsModal';
import { ChampionsGallery } from '../components/ChampionsGallery';
import { HighlightsGrid } from '../components/HighlightsGrid';
import { PlayerName } from '../components/PlayerName';
import { useChallenges } from '../hooks/useChallenges';
import { useChampions } from '../hooks/useChampions';
import { computeHighlights } from '../services/highlights';
import { RaceChart } from '../components/RaceChart';
import { RankingStats } from '../components/RankingPanel';
import { useBolaoData } from '../hooks/useBolaoData';
import { useRanking } from '../hooks/useRanking';
import { useRankingHistory } from '../hooks/useRankingHistory';
import { getRoundNumber } from '../services/matches';
import { formatPoints } from '../services/scoring';

interface RankingPageProps {
  currentUser: BolaoUser;
}

function Movement({ delta }: { delta: number | null }) {
  if (delta === null) return <span className="move move--none" aria-label="Sem histórico">–</span>;
  if (delta > 0) return <span className="move move--up" title={`Subiu ${delta}`}><i className="bi bi-caret-up-fill" aria-hidden="true" />{delta}<span className="sr-only"> posições acima</span></span>;
  if (delta < 0) return <span className="move move--down" title={`Caiu ${-delta}`}><i className="bi bi-caret-down-fill" aria-hidden="true" />{-delta}<span className="sr-only"> posições abaixo</span></span>;
  return <span className="move move--same" title="Manteve a posição"><i className="bi bi-dash" aria-hidden="true" /><span className="sr-only">Manteve</span></span>;
}

export function RankingPage({ currentUser }: RankingPageProps) {
  const { data, loading, error, lastLoadedAt, refresh } = useBolaoData();
  const [scope, setScope] = useState('season');
  const [detailsUser, setDetailsUser] = useState<RankingItem | null>(null);

  const rounds = useMemo(
    () => [...(data?.rounds || [])].sort((a, b) => getRoundNumber(a) - getRoundNumber(b)),
    [data?.rounds]
  );
  const roundId = scope === 'season' ? null : scope;
  const { ranking, loading: rankingLoading, error: rankingError } = useRanking(roundId, data?.version);
  const waiting = (loading && !data) || (rankingLoading && ranking.length === 0);
  const history = useRankingHistory(data?.version);
  const champions = useChampions(data?.version);
  const { challenges } = useChallenges(data?.season?.key || '', data?.version);
  // Destaques valem para a temporada inteira (ranking geral, nao o da rodada escolhida).
  const { ranking: seasonRanking } = useRanking(null, data?.version);
  const highlights = useMemo(() => computeHighlights(seasonRanking, history, challenges), [seasonRanking, history, challenges]);
  const nameOf = (userId: string) => seasonRanking.find((item) => item.id === userId)?.name
    || data?.users.find((user) => user.id === userId)?.name || 'Participante';

  // Movimento e ultimas 5 rodadas (so no ranking da temporada)
  const playedRounds = useMemo(() => [...new Set(history.map((row) => row.roundNumber))].sort((a, b) => a - b), [history]);
  const lastRound = playedRounds[playedRounds.length - 1];
  const previousRound = playedRounds[playedRounds.length - 2];
  const recentRounds = playedRounds.slice(-5);
  const participantsInRound = (roundNumber: number) => history.filter((row) => row.roundNumber === roundNumber).length;

  function getDelta(userId: string): number | null {
    if (previousRound === undefined) return null;
    const before = history.find((row) => row.userId === userId && row.roundNumber === previousRound);
    const after = history.find((row) => row.userId === userId && row.roundNumber === lastRound);
    return before && after ? before.position - after.position : null;
  }

  const podium = scope === 'season' ? ranking.filter((item) => item.points > 0).slice(0, 3) : [];
  const selectedRound = rounds.find((round) => round.id === roundId);

  return (
    <section className="page-stack">
      <header className="page-header">
        <div>
          <span className="eyebrow">{data?.season?.name || 'Temporada'}</span>
          <div className="title-help"><h1>Ranking</h1><HelpLink topic="pontuacao" label="pontuação e desempate" /></div>
          <p>{scope === 'season' ? 'Classificação geral do bolão na temporada.' : `Pontuação da ${selectedRound?.name || 'rodada'}.`}</p>
        </div>
        <div className="page-header__actions">
          <select value={scope} onChange={(event) => setScope(event.target.value)} aria-label="Escolher ranking">
            <option value="season">Temporada</option>
            {rounds.map((round) => <option key={round.id} value={round.id}>{round.name}</option>)}
          </select>
          <button type="button" className="ghost-button" onClick={refresh} disabled={loading}>
            <i className="bi bi-arrow-clockwise" aria-hidden="true" /> Atualizar
          </button>
          {lastLoadedAt ? <span className="muted-text">às {lastLoadedAt}</span> : null}
        </div>
      </header>

      {error || rankingError ? <div className="banner banner--error">{error || rankingError}</div> : null}

      {podium.length ? (
        <div className={`podium podium--count-${podium.length}`}>
          {podium.map((item) => (
            <button type="button" key={item.id} className={`podium__card podium__card--${item.position}`} onClick={() => setDetailsUser(item)}>
              <span className="podium__pos">{item.position}º</span>
              <strong className="podium__name"><PlayerName userId={item.id} name={item.name} size="md" /></strong>
              <span className="podium__points">{formatPoints(item.points)} <small>pts</small></span>
              <RankingStats item={item} />
            </button>
          ))}
        </div>
      ) : null}

      {scope === 'season' ? <HighlightsGrid highlights={highlights} nameOf={nameOf} /> : null}

      <section className="panel">
        <div className="table-wrap">
          <table className="data-table ranking-table">
            <thead>
              <tr>
                <th scope="col" className="num">#</th>
                {scope === 'season' ? <th scope="col" className="num"><span className="sr-only">Movimento</span></th> : null}
                <th scope="col">Participante</th>
                <th scope="col" className="num">Pts</th>
                <th scope="col" className="num" title="Cravadas (placar exato)"><i className="bi bi-bullseye" aria-hidden="true" /><span className="th-label"> Cravadas</span></th>
                <th scope="col" className="num" title="Na trave (acertou o resultado)"><i className="bi bi-record-circle" aria-hidden="true" /><span className="th-label"> Na trave</span></th>
                <th scope="col" className="num" title="Acertos em jogo bônus"><i className="bi bi-star" aria-hidden="true" /><span className="th-label"> Bônus</span></th>
                <th scope="col" className="num hide-sm">Palpites</th>
                {scope === 'season' && recentRounds.length ? <th scope="col" className="hide-sm">Últimas rodadas</th> : null}
              </tr>
            </thead>
            <tbody>
              {ranking.length === 0 ? (
                <tr><td colSpan={9} className="table-empty">{waiting ? 'Carregando ranking…' : 'Sem pontuação ainda.'}</td></tr>
              ) : ranking.map((item, index) => {
                const position = item.position ?? index + 1;
                return (
                  <tr key={item.id} className={`${position === 1 ? 'is-leader' : ''}${item.id === currentUser.id ? ' is-me' : ''}`}>
                    <td className="num"><span className={`pos-badge${position === 1 ? ' pos-badge--leader' : ''}`}>{position}</span></td>
                    {scope === 'season' ? <td className="num"><Movement delta={getDelta(item.id)} /></td> : null}
                    <td>
                      <button type="button" className="link-button" onClick={() => setDetailsUser(item)}><PlayerName userId={item.id} name={item.name} /></button>
                    </td>
                    <td className="num strong">{formatPoints(item.points)}</td>
                    <td className="num">{item.exactHits}</td>
                    <td className="num">{item.nearMisses}</td>
                    <td className="num">{item.bonusHits}</td>
                    <td className="num hide-sm">{item.betsCount}</td>
                    {scope === 'season' && recentRounds.length ? (
                      <td className="hide-sm">
                        <span className="form-strip">
                          {recentRounds.map((roundNumber) => {
                            const row = history.find((entry) => entry.userId === item.id && entry.roundNumber === roundNumber);
                            if (!row) return <span key={roundNumber} className="form-chip">–</span>;
                            const isLast = row.roundPosition === participantsInRound(roundNumber) && row.roundPosition > 1;
                            const tone = row.roundPosition === 1 && row.roundPoints > 0 ? 'best' : isLast ? 'worst' : 'mid';
                            return (
                              <span key={roundNumber} className={`form-chip form-chip--${tone}`} title={`${row.roundName}: ${formatPoints(row.roundPoints)} pts (${row.roundPosition}º)`}>
                                {formatPoints(row.roundPoints)}
                              </span>
                            );
                          })}
                        </span>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="table-note">
          Desempate: pontos, cravadas, na trave e jogos apostados. Persistindo o empate, a posição é dividida.
        </p>
      </section>

      {scope === 'season' ? (
        <section className="panel">
          <header className="panel__header"><h2>Corrida pelo título</h2><span className="muted-text">Pontos acumulados por rodada</span></header>
          <RaceChart history={history} />
        </section>
      ) : null}

      {scope === 'season' ? <ChampionsGallery champions={champions} /> : null}

      <DetailsModal user={detailsUser} data={data} roundId={roundId} onClose={() => setDetailsUser(null)} />
    </section>
  );
}
