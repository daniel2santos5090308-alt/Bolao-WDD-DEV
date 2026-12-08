import type { ChampionSeason } from '../services/champions';
import { formatPoints } from '../services/scoring';
import { PlayerName } from './PlayerName';

const MEDALS: Record<number, string> = { 1: 'Campeão', 2: 'Vice', 3: '3º lugar' };

/** Podio final de cada temporada encerrada. Some quando ainda nao ha nenhuma. */
export function ChampionsGallery({ champions }: { champions: ChampionSeason[] }) {
  if (!champions.length) return null;

  return (
    <section className="panel champions" aria-label="Galeria de campeões">
      <header className="panel__header">
        <h2><i className="bi bi-trophy-fill" aria-hidden="true" /> Galeria de campeões</h2>
        <span className="muted-text">Pódio final de cada temporada</span>
      </header>
      <ol className="champions__list">
        {champions.map((season) => (
          <li key={season.seasonKey} className="champions__season">
            <h3 className="champions__season-name">{season.seasonName}</h3>
            <ol className="champions__podium">
              {season.podium.map((entry) => (
                <li key={`${entry.position}-${entry.name}`} className={`champions__entry champions__entry--${entry.position}`}>
                  <span className="champions__medal">
                    {entry.position === 1 ? <i className="bi bi-trophy-fill" aria-hidden="true" /> : null}
                    {MEDALS[entry.position] || `${entry.position}º`}
                  </span>
                  <strong className="champions__name">
                    <PlayerName userId={entry.userId || ''} name={entry.name} size={entry.position === 1 ? 'md' : 'sm'} showTitle={false} />
                  </strong>
                  <span className="champions__points">{formatPoints(entry.points)} <small>pts</small></span>
                  <span className="champions__stats muted-text">{entry.exactHits} cravadas · {entry.nearMisses} na trave</span>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
    </section>
  );
}
