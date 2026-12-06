import { createContext } from 'react';
import type { AuthenticatedUser, UserRole } from '../api/client';

export interface AuthContextValue {
  user: AuthenticatedUser | null;
  role: UserRole;
  isLoading: boolean;
  isDemoMode: boolean;
  error: string;
  setDemoRole: (role: UserRole) => void;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
