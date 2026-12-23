import {
  BarChart3,
  ArrowRight,
  BookOpen,
  Flame,
  ListPlus,
  RefreshCw,
  RotateCcw,
  Search,
  Swords,
  User,
  WifiOff,
  Zap,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useMockTest } from '../lib/mock-test';
import { GitHubMark } from './GitHubMark';
import { isDue } from '../lib/progress-model';
import { useProgress } from '../lib/progress';
import { usePwa } from '../lib/pwa';
import { useOnline } from '../lib/use-online';

function Brand() {
  return (
    <Link to="/" className="brand" aria-label="Vinte, página inicial">
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 40 40" role="img">
          <rect width="40" height="40" rx="12" fill="#3B55FF" />
          <path
            d="M10.2 13.2 19.9 29.4 29.8 13.2"
            fill="none"
            stroke="#ffffff"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="30.8" cy="10.8" r="2.8" fill="#D8F36B" />
        </svg>
      </span>
      <span className="brand-word">
        vinte<span className="brand-dot">.</span>
      </span>
    </Link>
  );
}

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
  badge?: number;
  sidebarOnly?: boolean;
}

function accountInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'R';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function AppShell() {
  const { state } = useProgress();
  const { count: mockCount } = useMockTest();
  const location = useLocation();
  const showMockTray = mockCount > 0 && !location.pathname.startsWith('/teste');
  const { user } = useAuth();
  const online = useOnline();
  const { updateReady, applyUpdate } = usePwa();
  const dueCount = Object.keys(state.questions).filter((key) => isDue(state, key)).length;

  const navItems: NavItem[] = [
    { to: '/', label: 'Quick', icon: <Zap size={20} aria-hidden="true" />, end: true },
    { to: '/exams', label: 'Exames', icon: <BookOpen size={20} aria-hidden="true" /> },
    {
      to: '/questions',
      label: 'Perguntas',
      icon: <Search size={20} aria-hidden="true" />,
      sidebarOnly: true,
    },
    { to: '/battles', label: 'Batalhas', icon: <Swords size={20} aria-hidden="true" /> },
    {
      to: '/review',
      label: 'Rever',
      icon: <RotateCcw size={20} aria-hidden="true" />,
      badge: dueCount,
    },
    { to: '/progress', label: 'Progresso', icon: <BarChart3 size={20} aria-hidden="true" /> },
  ];

  const renderNav = (className: string) =>
    navItems
      .filter((item) => !(item.sidebarOnly && className === 'bottom-link'))
      .map((item) => (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        className={({ isActive }) => {
          const inLibrary = location.pathname === '/teste';
          const bottomLibrary =
            className === 'bottom-link' && location.pathname === '/questions';
          const libraryActive =
            item.to === '/exams' &&
            (inLibrary || bottomLibrary || location.pathname.startsWith('/exams'));
          return `${className} ${isActive || libraryActive ? 'is-active' : ''}`;
        }}
      >
        <span className="nav-icon">{item.icon}</span>
        <span className="nav-label">{item.label}</span>
        {item.badge && item.badge > 0 ? (
          <span className="nav-badge" aria-label={`${item.badge} para rever`}>
            {item.badge}
          </span>
        ) : null}
      </NavLink>
    ));

  return (
    <>
      <a className="skip-link" href="#main-content">
        Saltar para o conteúdo
      </a>

      <div className="app-shell">
        <aside className="sidebar">
          <div className="sidebar-top">
            <Brand />
            <p className="sidebar-tagline">Exames nacionais, ponto por ponto.</p>
          </div>
          <nav className="sidebar-nav" aria-label="Navegação principal">
            {renderNav('side-link')}
          </nav>
          <div className="sidebar-foot">
            <Link to="/account" className="sidebar-account" aria-label={user ? `Conta de ${user.displayName}` : 'Entrar na conta'}>
              <span className="sidebar-account-avatar" aria-hidden="true">
                {user?.avatarUrl ? (
                  <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />
                ) : user ? (
                  accountInitials(user.displayName)
                ) : (
                  <User size={15} />
                )}
              </span>
              <span className="sidebar-account-copy">
                {user ? (
                  <>
                    <strong>{user.displayName}</strong>
                    <span>{user.email}</span>
                  </>
                ) : (
                  <strong>Entrar na conta</strong>
                )}
              </span>
            </Link>
            <div className="sidebar-streak">
              <span className="sidebar-streak-icon" aria-hidden="true">
                <Flame size={18} />
              </span>
              <div>
                <strong>
                  {state.streak.count} {state.streak.count === 1 ? 'dia' : 'dias'}
                </strong>
                <span>de sequência</span>
              </div>
            </div>
            <p>Matemática A · Prova 635</p>
            <a
              className="sidebar-github"
              href="https://github.com/jose-carlos-sousa/vinte"
              target="_blank"
              rel="noreferrer"
              aria-label="Código da Vinte no GitHub"
            >
              <GitHubMark size={15} /> Código no GitHub
            </a>
          </div>
        </aside>

        <div className="app-content">
          <header className="mobile-header">
            <Brand />
            <div className="mobile-header-right">
              <Link
                to="/account"
                className="mobile-account"
                aria-label={user ? `Conta de ${user.displayName}` : 'Entrar na conta'}
              >
                {user?.avatarUrl ? (
                  <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />
                ) : user ? (
                  <span className="mobile-account-initials" aria-hidden="true">
                    {accountInitials(user.displayName)}
                  </span>
                ) : (
                  <User size={16} aria-hidden="true" />
                )}
              </Link>
              {!online ? (
                <span className="mobile-offline" aria-label="Sem ligação">
                  <WifiOff size={16} aria-hidden="true" />
                </span>
              ) : null}
              <span className="mobile-streak" aria-label={`${state.streak.count} dias de sequência`}>
                <Flame size={16} aria-hidden="true" />
                {state.streak.count}
              </span>
            </div>
          </header>

          <div className="global-notices">
            {!online ? (
              <div className="global-notice notice-offline" role="status">
                <WifiOff size={17} aria-hidden="true" />
                <span>
                  <strong>Estás offline.</strong> O conteúdo guardado continua disponível.
                </span>
              </div>
            ) : null}
            {updateReady ? (
              <div className="global-notice notice-update" role="status">
                <RefreshCw size={17} aria-hidden="true" />
                <span>
                  <strong>Nova versão disponível.</strong> Atualiza para receberes as melhorias.
                </span>
                <button type="button" className="btn btn-primary btn-sm" onClick={applyUpdate}>
                  Atualizar
                </button>
              </div>
            ) : null}
          </div>

          <main id="main-content" className={`app-main ${showMockTray ? 'has-mock-tray' : ''}`} tabIndex={-1}>
            <Outlet />
          </main>
        </div>
      </div>

      <nav className="bottom-nav" aria-label="Navegação principal">
        {renderNav('bottom-link')}
      </nav>

      {showMockTray ? (
        <Link to="/teste" className="mock-tray">
          <span className="mock-tray-icon" aria-hidden="true">
            <ListPlus size={19} />
          </span>
          <span className="mock-tray-copy">
            <strong>
              {mockCount} {mockCount === 1 ? 'pergunta' : 'perguntas'} no teste
            </strong>
            <span>Continua a escolher ou abre para começar</span>
          </span>
          <span className="mock-tray-action">
            Abrir teste <ArrowRight size={16} aria-hidden="true" />
          </span>
        </Link>
      ) : null}
    </>
  );
}
