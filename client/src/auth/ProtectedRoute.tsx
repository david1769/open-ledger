import type { ReactNode } from 'react';
import type { UserRole } from '../api/client';
import { LoginPage } from './LoginPage';
import { useAuth } from './useAuth';

export function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: ReactNode;
}) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Checking your secure session…
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  if (!allowedRoles.includes(user.role)) {
    return (
      <div
        className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900"
        role="alert"
      >
        Your account does not have permission to access this area.
      </div>
    );
  }

  return children;
}
