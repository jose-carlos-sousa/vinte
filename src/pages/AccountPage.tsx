import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Swords,
  User,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { GitHubMark } from '../components/GitHubMark';
import { useAuth } from '../lib/auth';
import { useOnline } from '../lib/use-online';

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'R';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

function safeNext(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return '/battles';
  return value;
}

export function AccountPage() {
  const { user, loading, googleEnabled, login, register, logout } = useAuth();
  const online = useOnline();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const next = safeNext(searchParams.get('next'));
  const [mode, setMode] = useState<'login' | 'register'>(
    searchParams.get('mode') === 'register' ? 'register' : 'login',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (!email.trim() || !password) {
      setError('Preenche o email e a palavra-passe.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'register') {
        await register(email.trim(), password, displayName.trim() || undefined);
      } else {
        await login(email.trim(), password);
      }
      navigate(next, { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível continuar.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    setError('');
    try {
      await logout();
      navigate('/', { replace: true });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="page auth-page">
        <div className="auth-card card" aria-label="A carregar conta">
          <div className="skeleton-line skeleton-short" />
          <div className="skeleton-line" />
          <div className="skeleton-line skeleton-mid" />
        </div>
      </div>
    );
  }

  return (
    <div className="page auth-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">A tua conta</p>
          <h1>{user ? 'Conta Vinte' : 'Entrar'}</h1>
          <p className="page-lead">
            As contas servem para as batalhas 1v1 e para guardar a tua classificação Glicko-2. O
            progresso de estudo no Quick e nos exames continua local neste dispositivo.
          </p>
        </div>
      </header>

      {!online ? (
        <p className="offline-inline" role="status">
          <Info size={16} aria-hidden="true" /> Sem ligação: não é possível entrar ou criar conta
          neste momento.
        </p>
      ) : null}

      {user ? (
        <>
          <section className="account-hero card">
            <div className="account-avatar" aria-hidden="true">
              {user.avatarUrl ? (
                <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" />
              ) : (
                <span>{initials(user.displayName)}</span>
              )}
            </div>
            <div className="account-copy">
              <p className="eyebrow">Sessão iniciada</p>
              <h2>{user.displayName}</h2>
              <p className="account-email">
                <Mail size={15} aria-hidden="true" /> {user.email}
              </p>
              <p className="account-since">
                Conta criada em{' '}
                {new Intl.DateTimeFormat('pt-PT', { dateStyle: 'long' }).format(
                  new Date(user.createdAt),
                )}
                .
              </p>
            </div>
          </section>

          <div className="account-actions">
            <Link to="/battles" className="btn btn-primary">
              <Swords size={18} aria-hidden="true" /> Ir para as batalhas
            </Link>
            <Link to="/progress" className="btn btn-secondary">
              Ver progresso
            </Link>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void handleLogout()}
              disabled={busy || !online}
            >
              <LogOut size={17} aria-hidden="true" /> Terminar sessão
            </button>
          </div>
        </>
      ) : (
        <section className="auth-card card">
          <div className="auth-tabs" role="tablist" aria-label="Entrar ou criar conta">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`auth-tab ${mode === 'login' ? 'is-active' : ''}`}
              onClick={() => {
                setMode('login');
                setError('');
              }}
            >
              Entrar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`auth-tab ${mode === 'register' ? 'is-active' : ''}`}
              onClick={() => {
                setMode('register');
                setError('');
              }}
            >
              Criar conta
            </button>
          </div>

          {googleEnabled ? (
            <>
              <a href="/api/auth/google/start" className="btn btn-secondary btn-wide auth-google">
                <span className="auth-google-mark" aria-hidden="true">
                  G
                </span>{' '}
                Continuar com Google
              </a>
              <div className="auth-divider">
                <span>ou com email</span>
              </div>
            </>
          ) : null}

          <form className="auth-form" onSubmit={(event) => void submit(event)}>
            {mode === 'register' ? (
              <div className="auth-field">
                <label className="field-label" htmlFor="account-name">
                  Nome (opcional)
                </label>
                <div className="auth-input-wrap">
                  <User size={17} aria-hidden="true" />
                  <input
                    id="account-name"
                    className="text-input"
                    type="text"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    autoComplete="name"
                    maxLength={60}
                    placeholder="Como queres aparecer"
                  />
                </div>
              </div>
            ) : null}
            <div className="auth-field">
              <label className="field-label" htmlFor="account-email">
                Email
              </label>
              <div className="auth-input-wrap">
                <Mail size={17} aria-hidden="true" />
                <input
                  id="account-email"
                  className="text-input"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  inputMode="email"
                  required
                  placeholder="nome@exemplo.pt"
                />
              </div>
            </div>
            <div className="auth-field">
              <label className="field-label" htmlFor="account-password">
                Palavra-passe
              </label>
              <div className="auth-input-wrap">
                <Lock size={17} aria-hidden="true" />
                <input
                  id="account-password"
                  className="text-input"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  minLength={mode === 'register' ? 8 : undefined}
                  required
                  placeholder={mode === 'register' ? 'Mínimo 8 caracteres' : 'A tua palavra-passe'}
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
              {mode === 'register' ? (
                <p className="field-hint">Usa pelo menos 8 caracteres.</p>
              ) : null}
            </div>

            {error ? (
              <p className="auth-error" role="alert">
                <Info size={16} aria-hidden="true" /> {error}
              </p>
            ) : null}

            <button
              type="submit"
              className="btn btn-primary btn-wide"
              disabled={busy || !online}
            >
              {busy ? (
                <Loader2 size={18} className="spin" aria-hidden="true" />
              ) : mode === 'login' ? (
                <LogIn size={18} aria-hidden="true" />
              ) : (
                <CheckCircle2 size={18} aria-hidden="true" />
              )}
              {busy ? 'A processar…' : mode === 'login' ? 'Entrar' : 'Criar conta'}
            </button>
            {next !== '/battles' ? (
              <p className="auth-next-hint">
                <ArrowRight size={14} aria-hidden="true" /> Depois de entrares voltas ao sítio onde
                estavas.
              </p>
            ) : null}
          </form>
        </section>
      )}

      <p className="account-github">
        <GitHubMark size={15} /> Código aberto em{' '}
        <a
          href="https://github.com/jose-carlos-sousa/vinte"
          target="_blank"
          rel="noreferrer"
        >
          github.com/jose-carlos-sousa/vinte
        </a>
      </p>
    </div>
  );
}
