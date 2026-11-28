import type { Highlight } from '../services/highlights';
import { PlayerName } from './PlayerName';

/** Destaques da temporada (Fase 15), com o visual equipado de cada um. */
export function HighlightsGrid({ highlights, nameOf }: { highlights: Highlight[]; nameOf(userId: string): string }) {
  if (!highlights.length) return null;

  return (
    <section className="panel highlights-panel" aria-label="Destaques da temporada">
      <header className="panel__header"><h2>Destaques da temporada</h2></header>
      <ul className="highlights-grid">
        {highlights.map((highlight) => (
          <li key={highlight.key} className={`highlight-card highlight-card--${highlight.key}`}>
            <span className="highlight-card__title"><i className={`bi ${highlight.icon}`} aria-hidden="true" /> {highlight.title}</span>
            <span className="highlight-card__players">
              {highlight.userIds.map((userId) => (
                <PlayerName key={userId} userId={userId} name={nameOf(userId)} showTitle={false} />
              ))}
            </span>
            <span className="highlight-card__value">{highlight.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
