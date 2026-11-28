/** Conquistas (Fase 12): regras puras, sem banco. O banco calcula o progresso. */

export interface Achievement {
  code: string;
  name: string;
  description: string;
  goal: number;
  progress: number;
  unlocked: boolean;
}

export function toAchievement(row: Record<string, unknown>): Achievement {
  const goal = Math.max(1, Number(row.goal ?? 1));
  return {
    code: String(row.code ?? ''),
    name: String(row.name ?? ''),
    description: String(row.description ?? ''),
    goal,
    progress: Math.min(goal, Math.max(0, Number(row.progress ?? 0))),
    unlocked: row.unlocked === true
  };
}

export interface ItemLock {
  achievement: Achievement | null;
  /** "Paredão (Acertar 3 empates 0x0) · 1/3" */
  text: string;
}

/**
 * Item com conquista ainda nao liberada: devolve o que falta. Item livre ou
 * conquista ja liberada: null.
 */
export function getItemLock(unlockAchievement: string | null | undefined, achievements: Achievement[]): ItemLock | null {
  if (!unlockAchievement) return null;
  const achievement = achievements.find((item) => item.code === unlockAchievement) || null;
  if (achievement?.unlocked) return null;
  if (!achievement) return { achievement: null, text: 'Liberado por uma conquista' };
  return {
    achievement,
    text: `${achievement.name} (${achievement.description}) · ${achievement.progress}/${achievement.goal}`
  };
}

/** Porcentagem para a barra de progresso (0 a 100). */
export function progressPercent(achievement: Achievement): number {
  return Math.round((achievement.progress / achievement.goal) * 100);
}
