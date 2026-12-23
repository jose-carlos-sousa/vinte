import { Link, useLocation } from 'react-router-dom';
import { useMockTest } from '../lib/mock-test';

const TABS = [
  { to: '/exams', label: 'Exames', match: (path: string) => path === '/exams' || path.startsWith('/exams/') },
  { to: '/questions', label: 'Perguntas', match: (path: string) => path === '/questions' },
  { to: '/teste', label: 'O meu teste', match: (path: string) => path === '/teste' },
];

export function LibraryTabs() {
  const { pathname } = useLocation();
  const { count } = useMockTest();
  const isExamDetail =
    pathname.startsWith('/exams/') && pathname !== '/exams';

  if (isExamDetail) return null;

  return (
    <nav className="library-tabs" aria-label="Biblioteca de estudo">
      {TABS.map((tab) => {
        const active = tab.match(pathname);
        return (
          <Link
            key={tab.to}
            to={tab.to}
            className={`library-tab ${active ? 'is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            {tab.label}
            {tab.to === '/teste' && count > 0 ? (
              <span className="library-tab-count">{count}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
