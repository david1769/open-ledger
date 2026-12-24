import { useEffect, useState } from 'react';
import { ApiError, apiClient, type PublicSummary } from './api/client';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { useAuth } from './auth/useAuth';
import { AuditorLedger } from './components/AuditorLedger';
import { OfficialConsole } from './components/OfficialConsole';
import { ProcurementWorkflow } from './components/ProcurementWorkflow';
import { PublicFundingFlow } from './components/PublicFundingFlow';
import { SupplierBidPage } from './components/SupplierBidPage';
import { MainLayout } from './layout/MainLayout';

const currencyFormatter = new Intl.NumberFormat('en-ZA', {
  style: 'currency',
  currency: 'ZAR',
  maximumFractionDigits: 0,
});

function formatCurrency(value: string | number): string {
  const amount = Number(value);
  return Number.isFinite(amount) ? currencyFormatter.format(amount) : '—';
}

function App() {
  const { role: activeRole, setDemoRole, user, isDemoMode } = useAuth();
  const [summary, setSummary] = useState<PublicSummary | null>(null);
  const [summaryError, setSummaryError] = useState('');
  const [summaryIs503, setSummaryIs503] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const isOfficialRoute = window.location.pathname === '/official';
  const isAuditorRoute = window.location.pathname === '/auditor';
  const isSupplierRoute = window.location.pathname === '/supplier';
  const isPublicLanding = !isOfficialRoute && !isAuditorRoute && !isSupplierRoute;
  const showDemoPersonaView = isDemoMode && isPublicLanding;
  const officialRoles = [
    'PROCUREMENT_OFFICER',
    'BID_ADJUDICATION_COMMITTEE',
    'CFO_APPROVER',
  ] as const;
  const isOfficialPersona = officialRoles.some((role) => role === activeRole);

  useEffect(() => {
    let active = true;
    void apiClient
      .getPublicSummary()
      .then((result) => {
        if (active) {
          setSummary(result);
          setSummaryIs503(false);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setSummary(null);
          const is503 = error instanceof ApiError && error.status === 503;
          setSummaryIs503(is503);
          setSummaryError(
            is503
              ? ''
              : error instanceof Error
                ? error.message
                : 'Unable to load public summary.',
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [refreshKey, user?.id]);

  function refreshSummary(): void {
    setIsLoading(true);
    setSummaryError('');
    setSummaryIs503(false);
    setRefreshKey((current) => current + 1);
  }

  const metrics = [
    {
      label: 'Total budget allocated',
      value: summary ? formatCurrency(summary.totalBudgetAllocated) : '—',
      detail: 'Publicly allocated funding',
      tone: 'text-[#123b36]',
      icon: 'R',
    },
    {
      label: 'Funds disbursed',
      value: summary ? formatCurrency(summary.totalDisbursed) : '—',
      detail: 'Allocated less remaining balance',
      tone: 'text-sky-700',
      icon: '↗',
    },
    {
      label: 'Rands saved',
      value: summary ? formatCurrency(summary.totalRandsSaved) : '—',
      detail: 'Blocked before award',
      tone: 'text-amber-700',
      icon: '✓',
    },
    {
      label: 'Active projects',
      value: summary ? summary.activeProjectCount.toLocaleString('en-ZA') : '—',
      detail: 'Allocations with funds remaining',
      tone: 'text-violet-700',
      icon: '▦',
    },
  ];

  return (
    <MainLayout
      activeRole={activeRole}
      onRoleChange={setDemoRole}
      onDemoReset={refreshSummary}
    >
      <section className="mb-9 flex flex-col justify-between gap-5 md:flex-row md:items-end">
        <div>
          <p className="mb-3 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[#356a61]">
            <span className="size-2 rounded-full bg-emerald-500" />
            Public funding · Live oversight
          </p>
          <h1 className="max-w-3xl text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
            Public money, visible at every step.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
            Track allocations, procurement decisions, and the safeguards that
            protect public funds across South Africa.
          </p>
        </div>
        <div className="inline-flex w-fit items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
          <svg
            aria-hidden="true"
            className="size-4"
            fill="none"
            viewBox="0 0 20 20"
          >
            <path
              d="M10 2.5 16 5v4.3c0 4-2.5 6.7-6 8.2-3.5-1.5-6-4.2-6-8.2V5l6-2.5Z"
              stroke="currentColor"
              strokeLinejoin="round"
              strokeWidth="1.5"
            />
            <path
              d="m7.3 9.8 1.8 1.8 3.7-3.8"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.5"
            />
          </svg>
          Integrity controls active
        </div>
      </section>

      <section aria-labelledby="summary-heading">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              className="text-lg font-bold tracking-tight text-slate-900"
              id="summary-heading"
            >
              Funding overview
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              A current snapshot of public allocations and procurement outcomes.
            </p>
          </div>
          <button
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-60"
            disabled={isLoading}
            onClick={refreshSummary}
            type="button"
          >
            {isLoading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        {summaryIs503 && (
          <div
            aria-live="polite"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900"
            role="status"
          >
            <span>
              <span className="mr-2 inline-block animate-spin">⟳</span>
              <span className="font-semibold">Waking DB…</span> The database is
              resuming from idle suspension. This takes a few seconds.
            </span>
            <button
              className="rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
              disabled={isLoading}
              onClick={refreshSummary}
              type="button"
            >
              Retry
            </button>
          </div>
        )}

        {summaryError && (
          <div
            aria-live="polite"
            className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            role="status"
          >
            <span className="font-semibold">Summary unavailable.</span>{' '}
            {summaryError} Check that the backend is running and its database is
            initialized.
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((metric) => (
            <article
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              key={metric.label}
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-semibold text-slate-600">
                  {metric.label}
                </p>
                <span
                  aria-hidden="true"
                  className={`flex size-9 items-center justify-center rounded-xl bg-slate-50 text-sm font-bold ${metric.tone}`}
                >
                  {metric.icon}
                </span>
              </div>
              <p
                aria-label={isLoading ? 'Loading value' : metric.value}
                className={`mt-5 min-h-9 text-2xl font-bold tracking-tight text-slate-950 ${
                  isLoading ? 'animate-pulse text-slate-300' : ''
                }`}
              >
                {isLoading ? '••••••' : metric.value}
              </p>
              <p className="mt-2 text-xs text-slate-500">{metric.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-8 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#e8f1ef] text-[#123b36]">
              <svg
                aria-hidden="true"
                className="size-5"
                fill="none"
                viewBox="0 0 24 24"
              >
                <path
                  d="M4 19.5h16M6.5 16V9.5m5.5 6.5V4.5m5.5 11.5v-4"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="1.7"
                />
              </svg>
            </span>
            <div>
              <h2 className="font-bold text-slate-900">
                Transparency is built into procurement
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                Supplier eligibility, director conflicts, price benchmarks, and
                bidder signals are checked before an award. Audit events are
                linked into a verifiable hash chain.
              </p>
            </div>
          </div>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
            Public accountability
          </p>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Sensitive identity and banking fields are excluded from citizen
            responses. Choose a demo persona above to explore role-specific
            controls.
          </p>
        </article>
      </section>

      {isPublicLanding &&
        (!showDemoPersonaView || activeRole === 'CITIZEN') && (
          <PublicFundingFlow />
        )}
      {(isOfficialRoute ||
        (showDemoPersonaView &&
          (activeRole === 'SUPPLIER' || isOfficialPersona))) && (
        <ProtectedRoute
          allowedRoles={[
            'SUPPLIER',
            'PROCUREMENT_OFFICER',
            'BID_ADJUDICATION_COMMITTEE',
            'CFO_APPROVER',
          ]}
        >
          {user?.role === 'SUPPLIER' ? (
            <ProcurementWorkflow />
          ) : (
            <OfficialConsole onAwardCleared={refreshSummary} />
          )}
        </ProtectedRoute>
      )}
      {(isSupplierRoute || (showDemoPersonaView && activeRole === 'SUPPLIER')) && (
        <ProtectedRoute allowedRoles={['SUPPLIER']}>
          <SupplierBidPage />
        </ProtectedRoute>
      )}
      {(isAuditorRoute ||
        (showDemoPersonaView && activeRole === 'AGSA_AUDITOR')) && (
        <ProtectedRoute allowedRoles={['AGSA_AUDITOR']}>
          <OfficialConsole />
          <AuditorLedger className="mt-10" />
        </ProtectedRoute>
      )}
    </MainLayout>
  );
}

export default App;
