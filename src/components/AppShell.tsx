import type { ReactNode } from 'react';
import { appRoutes, type AppRoute } from '../app/routes';
import { useAppUpdate } from '../hooks/useAppUpdate';

interface AppShellProps {
  children: ReactNode;
  currentUser: BolaoUser;
  /** Nome da temporada ativa, por exemplo "Brasileirão 2027". */
  seasonName: string;
  /** Desafios esperando a resposta do participante (aviso no menu Jogos). */
  challengeInbox?: number;
  activeRoute: AppRoute;
  coinBalance: number;
  coinLoading?: boolean;
  onNavigate(route: AppRoute): void;
  onLogout(): void | Promise<void>;
}

export function AppShell({ children, currentUser, seasonName, challengeInbox = 0, activeRoute, coinBalance, coinLoading = false, onNavigate, onLogout }: AppShellProps) {
  const isAdmin = currentUser.role === 'admin';
  const visibleRoutes = appRoutes.filter((route) => !route.hidden && (!route.adminOnly || isAdmin));
  const updateAvailable = useAppUpdate();

  return (
    <div className="app-shell">
      <header className="topbar">
        <button type="button" className="brand" onClick={() => onNavigate('jogos')} aria-label="Ir para os jogos">
          <span className="brand__mark">WDD</span>
          <span className="brand__text">
            <strong>Bolão WDD</strong>
            <small>{seasonName || 'Brasileirão'}</small>
          </span>
        </button>

        <nav className="topnav" aria-label="Navegação principal">
          {visibleRoutes.map((route) => (
            <button
              key={route.id}
              type="button"
              className={route.id === activeRoute ? 'is-active' : ''}
              aria-current={route.id === activeRoute ? 'page' : undefined}
              onClick={() => onNavigate(route.id)}
              aria-label={route.id === 'jogos' && challengeInbox ? `${route.label}, ${challengeInbox} ${challengeInbox === 1 ? 'desafio' : 'desafios'} para você` : undefined}
            >
              <i className={`bi ${route.icon}`} aria-hidden="true" />
              {route.label}
              {route.id === 'jogos' && challengeInbox ? <span className="nav-badge" aria-hidden="true">{challengeInbox}</span> : null}
            </button>
          ))}
        </nav>

        <div className="topbar__right">
          {/* Admin nao participa do bolao: sem carteira, sem saldo no topo. */}
          {!isAdmin ? (
            <button type="button" className="coin-pill" onClick={() => onNavigate('coins')} aria-label={coinLoading ? 'Saldo de WDD Coins: carregando' : `Saldo de WDD Coins: ${coinBalance.toLocaleString('pt-BR')}`}>
              <i className="bi bi-coin" aria-hidden="true" />
              <strong>{coinLoading ? '…' : coinBalance.toLocaleString('pt-BR')}</strong>
            </button>
          ) : null}
          <button
            type="button"
            className={`ghost-button help-button${activeRoute === 'ajuda' ? ' is-active' : ''}`}
            onClick={() => onNavigate('ajuda')}
            aria-label="Ajuda"
            title="Ajuda: como funciona o bolão"
          >
            <i className="bi bi-question-circle" aria-hidden="true" />
          </button>
          <span className="topbar__user">{currentUser.name}</span>
          <button type="button" className="ghost-button" onClick={onLogout} aria-label="Sair">
            <i className="bi bi-box-arrow-right" aria-hidden="true" />
            <span>Sair</span>
          </button>
        </div>
      </header>

      {updateAvailable ? (
        <div className="update-banner" role="status">
          <span><i className="bi bi-arrow-repeat" aria-hidden="true" /> Nova versão do Bolão WDD disponível.</span>
          <button type="button" className="primary-button" onClick={() => window.location.reload()}>Atualizar o app</button>
        </div>
      ) : null}

      <main className="app-main">{children}</main>

      <nav className="bottom-nav" aria-label="Navegação principal">
        {visibleRoutes.map((route) => (
          <button
            key={route.id}
            type="button"
            className={route.id === activeRoute ? 'is-active' : ''}
            aria-current={route.id === activeRoute ? 'page' : undefined}
            onClick={() => onNavigate(route.id)}
            aria-label={route.id === 'jogos' && challengeInbox ? `${route.label}, ${challengeInbox} ${challengeInbox === 1 ? 'desafio' : 'desafios'} para você` : undefined}
          >
            <i className={`bi ${route.icon}`} aria-hidden="true" />
            <span>{route.label}</span>
            {route.id === 'jogos' && challengeInbox ? <span className="nav-badge" aria-hidden="true">{challengeInbox}</span> : null}
          </button>
        ))}
      </nav>
    </div>
  );
}
