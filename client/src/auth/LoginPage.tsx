import { useState, type FormEvent } from 'react';
import { useAuth } from './useAuth';

export function LoginPage({ onSuccess }: { onSuccess?: () => void } = {}) {
  const { login, isLoading, error, isDemoMode } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginError('');
    try {
      await login(email, password);
      onSuccess?.();
    } catch (submitError) {
      setLoginError(
        submitError instanceof Error
          ? submitError.message
          : 'Unable to sign in.',
      );
    }
  }

  return (
    <section className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#356a61]">
        Secure sign in
      </p>
      <h2 className="mt-2 text-xl font-bold text-slate-950">
        <span id="institutional-sign-in-heading">Sign in to OpenLedger ZA</span>
      </h2>
      <p className="mt-2 text-sm text-slate-600">
        Official actions require an authenticated account with an authorized
        role.
      </p>
      <form className="mt-5 space-y-4" onSubmit={(event) => void submit(event)}>
        <label className="grid gap-1.5 text-sm font-medium text-slate-700">
          Email
          <input
            autoComplete="username"
            className="min-h-11 rounded-lg border border-slate-300 px-3"
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
        </label>
        <label className="grid gap-1.5 text-sm font-medium text-slate-700">
          Password
          <input
            autoComplete="current-password"
            className="min-h-11 rounded-lg border border-slate-300 px-3"
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
        </label>
        {(loginError || (!loginError && error && !isDemoMode)) && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
            {loginError || error}
          </p>
        )}
        <button
          className="min-h-11 w-full rounded-lg bg-[#123b36] px-4 font-bold text-white disabled:opacity-60"
          disabled={isLoading}
          type="submit"
        >
          {isLoading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      {isDemoMode && (
        <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-xs leading-5 text-emerald-900">
          Demo mode is active. Use the role switcher to enter a seeded demo
          persona without a password.
        </p>
      )}
    </section>
  );
}
