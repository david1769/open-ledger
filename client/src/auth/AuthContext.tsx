import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AuthContext, type AuthContextValue } from './auth-context';
import {
  apiClient,
  setActiveDemoRole,
  type AuthenticatedUser,
  type UserRole,
} from '../api/client';

const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';

function getInitialRole(): UserRole {
  return 'CITIZEN';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<UserRole>(getInitialRole);
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [isDemoSession, setIsDemoSession] = useState(DEMO_MODE);

  useEffect(() => {
    let active = true;
    setActiveDemoRole(DEMO_MODE && isDemoSession ? role : null);
    async function fetchSession() {
      try {
        const currentUser = await apiClient.getCurrentUser();
        if (active) {
          setUser(currentUser);
          setError('');
          if (!DEMO_MODE) {
            setRole(currentUser.role);
          }
        }
      } catch (sessionError) {
        if (active) {
          setUser(null);
          setError(
            sessionError instanceof Error
              ? sessionError.message
              : 'Unable to load your session.',
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }
    void fetchSession();
    return () => {
      active = false;
    };
  }, [role, isDemoSession]);

  const refreshSession = useCallback(async () => {
    setIsLoading(true);
    try {
      const currentUser = await apiClient.getCurrentUser();
      setUser(currentUser);
      setError('');
    } catch (sessionError) {
      setUser(null);
      setError(
        sessionError instanceof Error
          ? sessionError.message
          : 'Unable to load your session.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  const setDemoRole = useCallback((nextRole: UserRole) => {
    if (!DEMO_MODE) {
      return;
    }
    setIsLoading(true);
    setIsDemoSession(true);
    setActiveDemoRole(nextRole);
    setRole(nextRole);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setIsLoading(true);
    try {
      const session = await apiClient.login(email, password);
      setIsDemoSession(false);
      setActiveDemoRole(null);
      setUser(session);
      setRole(session.role);
      setError('');
    } catch (loginError) {
      setUser(null);
      const message =
        loginError instanceof Error
          ? loginError.message
          : 'Unable to sign in.';
      setError(message);
      throw loginError;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setIsLoading(true);
    try {
      await apiClient.logout();
      setUser(null);
      setIsDemoSession(DEMO_MODE);
      setActiveDemoRole(DEMO_MODE ? 'CITIZEN' : null);
      setRole('CITIZEN');
      setError('');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      role,
      isLoading,
      isDemoMode: DEMO_MODE,
      error,
      setDemoRole,
      login,
      logout,
      refreshSession,
    }),
    [
      user,
      role,
      isLoading,
      error,
      setDemoRole,
      login,
      logout,
      refreshSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
