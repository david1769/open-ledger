import { useState, type ReactNode } from 'react';
import { apiClient, type UserRole } from '../api/client';
import { LoginPage } from '../auth/LoginPage';
import { useAuth } from '../auth/useAuth';

interface MainLayoutProps {
  children: ReactNode;
  activeRole: UserRole;
  onRoleChange: (role: UserRole) => void;
  onDemoReset?: () => void;
}

const roles: { id: UserRole; label: string; icon: string }[] = [
  { id: 'CITIZEN', label: 'Public Citizen', icon: '🌍' },
  { id: 'SUPPLIER', label: 'Supplier', icon: '🏢' },
  { id: 'PROCUREMENT_OFFICER', label: 'Supply Chain Official', icon: '🏛️' },
  {
    id: 'BID_ADJUDICATION_COMMITTEE',
    label: 'Bid Adjudication Committee',
    icon: '⚖️',
  },
  { id: 'CFO_APPROVER', label: 'CFO Approver', icon: '💼' },
  { id: 'AGSA_AUDITOR', label: 'AGSA Auditor', icon: '🔍' },
];

export function MainLayout({
  children,
  activeRole,
  onRoleChange,
  onDemoReset,
}: MainLayoutProps) {
  const { user, isDemoMode, logout } = useAuth();
  const [resetState, setResetState] = useState<
    'idle' | 'loading' | 'success' | 'error'
  >('idle');
  const [resetMessage, setResetMessage] = useState('');
  const [isSignInOpen, setIsSignInOpen] = useState(false);
  const isAuditor =
    activeRole === 'AGSA_AUDITOR' && user?.role === 'AGSA_AUDITOR';
  const canOpenOfficialWorkspace =
    user?.role === 'SUPPLIER' ||
    user?.role === 'PROCUREMENT_OFFICER' ||
    user?.role === 'BID_ADJUDICATION_COMMITTEE' ||
    user?.role === 'CFO_APPROVER';

  async function handleReset(): Promise<void> {
    setResetState('loading');
    setResetMessage('');

    try {
      const result = await apiClient.resetDemoData();
      setResetState('success');
      setResetMessage(result.message);
      onDemoReset?.();
    } catch (error) {
      setResetState('error');
      setResetMessage(
        error instanceof Error ? error.message : 'Unable to reset demo data.',
      );
    }
  }

  return (
    <div className="min-h-screen bg-[#f5f7fa] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-5 px-5 py-5 lg:px-10">
          <div className="flex flex-col justify-between gap-5 xl:flex-row xl:items-center">
            <a className="flex items-center gap-3 self-start" href="/">
              <span className="flex size-11 items-center justify-center rounded-xl bg-[#123b36] text-white shadow-sm">
                <svg
                  aria-hidden="true"
                  className="size-6"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <path
                    d="M12 3 19 6v5c0 4.7-2.9 8-7 10-4.1-2-7-5.3-7-10V6l7-3Z"
                    stroke="currentColor"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                  />
                  <path
                    d="m8.7 12.2 2.1 2.1 4.7-4.8"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.7"
                  />
                </svg>
              </span>
              <span>
                <span className="block text-[15px] font-bold tracking-tight text-slate-950">
                  OpenLedger ZA
                </span>
                <span className="block text-xs font-medium text-slate-500">
                  Public Fund Integrity Engine
                </span>
              </span>
            </a>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              {isDemoMode ? (
                <div
                  aria-label="Choose a demo persona"
                  className="flex max-w-4xl flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1"
                  role="group"
                >
                  {roles.map((role) => {
                    const selected = activeRole === role.id;
                    return (
                      <button
                        aria-pressed={selected}
                        className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 ${
                          selected
                            ? 'bg-white text-[#123b36] shadow-sm ring-1 ring-slate-200'
                            : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                        }`}
                        key={role.id}
                        onClick={() => {
                          onRoleChange(role.id);
                          setResetState('idle');
                          setResetMessage('');
                        }}
                        type="button"
                      >
                        <span aria-hidden="true">{role.icon}</span>
                        <span>{role.label}</span>
                      </button>
                    );
                  })}
                </div>
              ) : user ? (
                <div className="text-right text-sm">
                  <p className="font-semibold text-slate-800">
                    {user.fullName}
                  </p>
                  <p className="text-xs text-slate-500">{user.role}</p>
                </div>
              ) : (
                <p className="text-sm font-semibold text-slate-700">
                  Public access
                </p>
              )}

              {canOpenOfficialWorkspace && (
                <a
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  href="/official"
                >
                  Institutional workspace
                </a>
              )}
              {user?.role === 'SUPPLIER' && (
                <a
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#c6d9d4] bg-[#f1f7f5] px-4 text-sm font-semibold text-[#123b36] hover:bg-[#e6f0ed]"
                  href="/supplier"
                >
                  Submit a bid
                </a>
              )}
              {user?.role === 'AGSA_AUDITOR' && (
                <a
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  href="/auditor"
                >
                  Auditor ledger
                </a>
              )}
              {(!user || isDemoMode) && (
                <button
                  className="min-h-11 rounded-xl bg-[#123b36] px-4 text-sm font-semibold text-white hover:bg-[#0e302c]"
                  onClick={() => setIsSignInOpen(true)}
                  type="button"
                >
                  Institutional Sign-In
                </button>
              )}
              <button
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 text-sm font-semibold text-rose-800 transition hover:border-rose-300 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={
                  !isAuditor || !isDemoMode || resetState === 'loading'
                }
                onClick={handleReset}
                title={
                  isAuditor && isDemoMode
                    ? 'Reset demo records using the audit endpoint'
                    : 'Available only to the AGSA Auditor in demo mode'
                }
                type="button"
              >
                {resetState === 'loading' ? (
                  <span
                    aria-hidden="true"
                    className="size-4 animate-spin rounded-full border-2 border-rose-300 border-t-rose-800"
                  />
                ) : (
                  <svg
                    aria-hidden="true"
                    className="size-4"
                    fill="none"
                    viewBox="0 0 20 20"
                  >
                    <path
                      d="M3.3 9.2A6.7 6.7 0 0 1 15 5.1L16.7 7M16.7 7V3.7M16.7 7h-3.4M16.7 10.8A6.7 6.7 0 0 1 5 14.9L3.3 13m0 0v3.3m0-3.3h3.4"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="1.5"
                    />
                  </svg>
                )}
                Reset Demo Data
              </button>
              {user && (
                <button
                  className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700"
                  onClick={() => void logout()}
                  type="button"
                >
                  Sign out
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 text-xs">
            <p className="text-slate-500">
              {isDemoMode ? 'Demo persona:' : 'Signed in as:'}{' '}
              <span className="font-semibold text-slate-800">
                {isDemoMode
                  ? roles.find((role) => role.id === activeRole)?.label
                  : user?.fullName ?? 'Public Citizen'}
              </span>
              {!isAuditor && (
                <span className="ml-2 text-slate-400">
                  · Auditor access is required to reset
                </span>
              )}
            </p>
            <p className="inline-flex items-center gap-2 font-medium text-slate-500">
              <span className="size-2 rounded-full bg-emerald-500" />
              {isDemoMode ? 'Demo environment' : 'Public transparency'}
            </p>
          </div>

          {resetMessage && (
            <p
              aria-live="polite"
              className={`rounded-lg px-4 py-3 text-sm ${
                resetState === 'error'
                  ? 'bg-rose-50 text-rose-800'
                  : 'bg-emerald-50 text-emerald-800'
              }`}
              role={resetState === 'error' ? 'alert' : 'status'}
            >
              {resetMessage}
            </p>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-5 py-8 lg:px-10 lg:py-12">
        {children}
      </main>

      {isSignInOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setIsSignInOpen(false);
            }
          }}
        >
          <div
            aria-labelledby="institutional-sign-in-heading"
            aria-modal="true"
            className="relative w-full max-w-lg"
            role="dialog"
          >
            <button
              aria-label="Close sign-in"
              className="absolute right-3 top-3 z-10 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100"
              onClick={() => setIsSignInOpen(false)}
              type="button"
            >
              Close
            </button>
            <LoginPage onSuccess={() => setIsSignInOpen(false)} />
          </div>
        </div>
      )}

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-2 px-5 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between lg:px-10">
          <span>OpenLedger ZA · Public funding transparency</span>
          <span>Demo data only · South Africa</span>
        </div>
      </footer>
    </div>
  );
}
