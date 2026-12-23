import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { PublicUser } from '../../shared/auth';

interface AuthContextValue {
  user: PublicUser | null;
  loading: boolean;
  googleEnabled: boolean;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName?: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function parseError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string };
    if (body.message) return body.message;
  } catch {
    // Fall through to the generic message.
  }
  return `Pedido falhou (${response.status}).`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [googleEnabled, setGoogleEnabled] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [meResponse, configResponse] = await Promise.all([
        fetch('/api/auth/me', { headers: { Accept: 'application/json' } }),
        fetch('/api/auth/config', { headers: { Accept: 'application/json' } }),
      ]);
      if (meResponse.ok) {
        const body = (await meResponse.json()) as { user: PublicUser | null };
        setUser(body.user);
      }
      if (configResponse.ok) {
        const config = (await configResponse.json()) as { googleEnabled?: boolean };
        setGoogleEnabled(Boolean(config.googleEnabled));
      }
    } catch {
      // Offline or API unavailable: keep the current state.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!response.ok) throw new Error(await parseError(response));
    const body = (await response.json()) as { user: PublicUser };
    setUser(body.user);
  }, []);

  const register = useCallback(
    async (email: string, password: string, displayName?: string) => {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email, password, displayName }),
      });
      if (!response.ok) throw new Error(await parseError(response));
      const body = (await response.json()) as { user: PublicUser };
      setUser(body.user);
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', headers: { Accept: 'application/json' } });
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, googleEnabled, refresh, login, register, logout }),
    [user, loading, googleEnabled, refresh, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
