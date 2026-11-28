import { progressPercent, type Achievement } from '../services/achievementRules';

/**
 * Conquistas (Fases 12 e 14). "full": cartoes com barra de progresso (Coins, Perfil).
 * "compact": so as liberadas, como selos (vitrine no extrato de outro participante).
 */
export function AchievementList({ achievements, variant = 'full', emptyText = 'Nenhuma conquista ainda.' }: {
  achievements: Achievement[];
  variant?: 'full' | 'compact';
  emptyText?: string;
}) {
  if (variant === 'compact') {
    const unlocked = achievements.filter((item) => item.unlocked);
    if (!unlocked.length) return <p className="muted-text achievement-empty">{emptyText}</p>;
    return (
      <ul className="achievement-chips" aria-label="Conquistas liberadas">
        {unlocked.map((item) => (
          <li key={item.code} className="chip chip--open" title={item.description}>
            <i className="bi bi-award-fill" aria-hidden="true" /> {item.name}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul className="achievement-grid">
      {achievements.map((achievement) => (
        <li key={achievement.code} className={`achievement-card${achievement.unlocked ? ' is-unlocked' : ''}`}>
          <div className="achievement-card__head">
            <strong>{achievement.name}</strong>
            {achievement.unlocked ? <span className="chip chip--open">Liberada</span> : <span className="muted-text">{achievement.progress}/{achievement.goal}</span>}
          </div>
          <span className="achievement-card__desc">{achievement.description}</span>
          <div className="progress" role="progressbar" aria-label={`${achievement.name}: ${achievement.progress} de ${achievement.goal}`} aria-valuemin={0} aria-valuemax={achievement.goal} aria-valuenow={achievement.progress}>
            <span style={{ width: `${progressPercent(achievement)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
