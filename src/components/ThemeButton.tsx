import { Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import { getTheme, setTheme } from '../lib/theme';

export function ThemeButton() {
  const [theme, setCurrent] = useState(getTheme);
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className="theme-button"
      aria-label={next === 'dark' ? 'Mudar para modo escuro' : 'Mudar para modo claro'}
      onClick={() => {
        setTheme(next);
        setCurrent(next);
      }}
    >
      {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );
}
