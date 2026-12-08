export type AppRoute = 'jogos' | 'ranking' | 'classificacao' | 'coins' | 'perfil' | 'admin' | 'ajuda';

export interface RouteItem {
  id: AppRoute;
  label: string;
  icon: string;
  adminOnly?: boolean;
  /** Fora do menu (a Ajuda abre pelo "?" do topo e pelos "?" das telas). */
  hidden?: boolean;
}

export const appRoutes: RouteItem[] = [
  { id: 'jogos', label: 'Jogos', icon: 'bi-calendar-event' },
  { id: 'ranking', label: 'Ranking', icon: 'bi-trophy' },
  { id: 'classificacao', label: 'Tabela', icon: 'bi-table' },
  { id: 'coins', label: 'Coins', icon: 'bi-coin' },
  { id: 'perfil', label: 'Perfil', icon: 'bi-person-circle' },
  { id: 'admin', label: 'Admin', icon: 'bi-sliders', adminOnly: true },
  { id: 'ajuda', label: 'Ajuda', icon: 'bi-question-circle', hidden: true }
];

/** "#/ajuda/desafios" -> rota "ajuda" (a secao fica para a propria pagina). */
export function parseRouteFromHash(hash: string, isAdmin: boolean): AppRoute {
  const route = hash.replace(/^#\/?/, '').split('/')[0] as AppRoute;
  const allowed = appRoutes.some((item) => item.id === route && (!item.adminOnly || isAdmin));
  return allowed ? route : 'jogos';
}

/** Secao pedida na Ajuda: "#/ajuda/desafios" -> "desafios". */
export function parseHelpTopic(hash: string): string {
  const [route, topic] = hash.replace(/^#\/?/, '').split('/');
  return route === 'ajuda' && topic ? topic : '';
}
