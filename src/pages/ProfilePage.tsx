import { BarChart3, ChevronRight, Moon, RotateCcw, User, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { localDateKey, isDue } from '../lib/progress-model';
import { useProgress } from '../lib/progress';
import { isSoundOn, playDing, setSoundOn } from '../lib/sound';
import { getTheme, setTheme } from '../lib/theme';

export function ProfilePage() {
  const { state } = useProgress();
  const { user } = useAuth();
  const [sound, setSound] = useState(isSoundOn);
  const [dark, setDark] = useState(() => getTheme() === 'dark');
  const due = Object.keys(state.questions).filter((key) => isDue(state, key)).length;
  const todayXp = state.days[localDateKey()]?.xp ?? 0;

  const rows = [
    {
      to: '/review',
      icon: <RotateCcw size={20} aria-hidden="true" />,
      title: 'Rever',
      detail: due > 0 ? `${due} para hoje` : 'Em dia',
    },
    {
      to: '/progress',
      icon: <BarChart3 size={20} aria-hidden="true" />,
      title: 'Progresso',
      detail: `${todayXp}/${state.dailyGoal} XP hoje`,
    },
    {
      to: '/account',
      icon: <User size={20} aria-hidden="true" />,
      title: 'Conta',
      detail: user ? user.displayName : 'Entrar',
    },
  ];

  return (
    <div className="page profile-page">
      <header className="page-header">
        <h1>Perfil</h1>
      </header>
      <ul className="profile-list card">
        {rows.map((row) => (
          <li key={row.to}>
            <Link to={row.to} className="profile-row">
              {row.icon}
              <strong>{row.title}</strong>
              <span>{row.detail}</span>
              <ChevronRight size={18} aria-hidden="true" />
            </Link>
          </li>
        ))}
        <li>
          <label className="profile-row">
            <Moon size={20} aria-hidden="true" />
            <strong>Modo escuro</strong>
            <input
              type="checkbox"
              role="switch"
              checked={dark}
              onChange={(event) => {
                setTheme(event.target.checked ? 'dark' : 'light');
                setDark(event.target.checked);
              }}
            />
          </label>
        </li>
        <li>
          <label className="profile-row">
            <Volume2 size={20} aria-hidden="true" />
            <strong>Sons</strong>
            <input
              type="checkbox"
              role="switch"
              checked={sound}
              onChange={(event) => {
                setSoundOn(event.target.checked);
                setSound(event.target.checked);
                playDing();
              }}
            />
          </label>
        </li>
      </ul>
    </div>
  );
}
