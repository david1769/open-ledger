import { useEffect, useMemo, useState } from 'react';
import {
  ApiError,
  apiClient,
  downloadAuditExport,
  type BudgetAllocation,
  type ProjectTimeline,
  type PublicBlockedAlert,
} from '../api/client';

const currencyFormatter = new Intl.NumberFormat('en-ZA', {
  style: 'currency',
  currency: 'ZAR',
  maximumFractionDigits: 0,
});

function formatCurrency(value: string | number | null): string {
  if (value === null) {
    return 'Not recorded';
  }
  const amount = Number(value);
  return Number.isFinite(amount) ? currencyFormatter.format(amount) : '—';
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' });
}

export function PublicFundingFlow() {
  const [budgets, setBudgets] = useState<BudgetAllocation[]>([]);
  const [alerts, setAlerts] = useState<PublicBlockedAlert[]>([]);
  const [municipality, setMunicipality] = useState('');
  const [ward, setWard] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [timeline, setTimeline] = useState<ProjectTimeline | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isTimelineLoading, setIsTimelineLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [is503, setIs503] = useState(false);
  const [timelineError, setTimelineError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [exportError, setExportError] = useState('');
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'json' | null>(null);
  const [reportDescription, setReportDescription] = useState('');
  const [reportPhotoUrl, setReportPhotoUrl] = useState('');
  const [reportWard, setReportWard] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportConfirmed, setReportConfirmed] = useState(false);
  const [reportError, setReportError] = useState('');
  const [localDisputeStatus, setLocalDisputeStatus] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;

    async function loadPublicData(): Promise<void> {
      try {
        const [publicBudgets, blockedAlerts] = await Promise.all([
          apiClient.getPublicBudgets(),
          apiClient.getPublicAlerts(),
        ]);
        if (active) {
          setBudgets(publicBudgets);
          setAlerts(blockedAlerts);
          setErrorMessage('');
          setIs503(false);
        }
      } catch (error) {
        if (active) {
          const is503Error = error instanceof ApiError && error.status === 503;
          setIs503(is503Error);
          setErrorMessage(
            is503Error
              ? ''
              : error instanceof Error
                ? error.message
                : 'Unable to load public funding data.',
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void loadPublicData();
    return () => {
      active = false;
    };
  }, [refreshKey]);

  useEffect(() => {
    if (!selectedProjectId) {
      return;
    }

    let active = true;
    void apiClient
      .getProjectTimeline(selectedProjectId)
      .then((result) => {
        if (active) {
          setTimeline(result);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setTimeline(null);
          setTimelineError(
            error instanceof Error
              ? error.message
              : 'Unable to inspect this project timeline.',
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsTimelineLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [selectedProjectId]);

  function clearProjectSelection(): void {
    setSelectedProjectId('');
    setTimeline(null);
    setTimelineError('');
    setIsTimelineLoading(false);
    setReportDescription('');
    setReportPhotoUrl('');
    setReportWard('');
    setReportConfirmed(false);
    setReportError('');
  }

  async function handleExport(format: 'csv' | 'json'): Promise<void> {
    setExportingFormat(format);
    setExportError('');
    try {
      await downloadAuditExport(format);
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : 'Export failed.',
      );
    } finally {
      setExportingFormat(null);
    }
  }

  async function handleReport(projectId: string): Promise<void> {
    setReportSubmitting(true);
    setReportError('');
    try {
      const result = await apiClient.reportDiscrepancy(projectId, {
        description: reportDescription,
        ...(reportPhotoUrl.trim() ? { photoUrl: reportPhotoUrl.trim() } : {}),
        ...(reportWard.trim() ? { ward: reportWard.trim() } : {}),
      });
      setReportConfirmed(true);
      setLocalDisputeStatus((prev) => ({ ...prev, [projectId]: result.status }));
    } catch (error) {
      setReportError(
        error instanceof Error ? error.message : 'Report submission failed.',
      );
    } finally {
      setReportSubmitting(false);
    }
  }

  const municipalities = useMemo(
    () => [...new Set(budgets.map((budget) => budget.municipality))].sort(),
    [budgets],
  );
  const wards = useMemo(
    () =>
      [
        ...new Set(
          budgets
            .filter(
              (budget) =>
                !municipality || budget.municipality === municipality,
            )
            .map((budget) => budget.ward),
        ),
      ].sort((left, right) => left.localeCompare(right, 'en-ZA', { numeric: true })),
    [budgets, municipality],
  );
  const visibleBudgets = useMemo(
    () =>
      budgets.filter(
        (budget) =>
          (!municipality || budget.municipality === municipality) &&
          (!ward || budget.ward === ward),
      ),
    [budgets, municipality, ward],
  );

  return (
    <section className="mt-8 space-y-6" aria-label="Public citizen funding flow">
      <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 px-5 py-5 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-[#356a61]">
              Citizen flow · Browse public records
            </p>
            <h2 className="text-xl font-bold tracking-tight text-slate-950">
              Inspect public budget data
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Filter allocations by municipality and ward, then open a project
              lifecycle.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              disabled={isLoading || exportingFormat !== null}
              onClick={() => void handleExport('csv')}
              type="button"
            >
              {exportingFormat === 'csv' ? 'Downloading…' : '↓ CSV'}
            </button>
            <button
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              disabled={isLoading || exportingFormat !== null}
              onClick={() => void handleExport('json')}
              type="button"
            >
              {exportingFormat === 'json' ? 'Downloading…' : '↓ JSON'}
            </button>
            <button
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              disabled={isLoading}
              onClick={() => {
                setIsLoading(true);
                setErrorMessage('');
                setIs503(false);
                setRefreshKey((current) => current + 1);
              }}
              type="button"
            >
              {isLoading ? 'Loading…' : 'Refresh public data'}
            </button>
          </div>
        </div>

        {is503 && (
          <div
            aria-live="polite"
            className="mx-5 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900"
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
              onClick={() => {
                setIsLoading(true);
                setIs503(false);
                setRefreshKey((current) => current + 1);
              }}
              type="button"
            >
              Retry
            </button>
          </div>
        )}

        {exportError && (
          <div
            aria-live="polite"
            className="mx-5 mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            role="alert"
          >
            Export failed: {exportError}
          </div>
        )}

        <div className="grid gap-3 border-b border-slate-100 bg-slate-50/70 p-5 sm:grid-cols-2">
          <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
            Municipality
            <select
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900"
              onChange={(event) => {
                setMunicipality(event.target.value);
                setWard('');
                clearProjectSelection();
              }}
              value={municipality}
            >
              <option value="">All municipalities</option>
              {municipalities.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
            Filter by ward
            <select
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900"
              onChange={(event) => {
                setWard(event.target.value);
                clearProjectSelection();
              }}
              value={ward}
            >
              <option value="">All wards</option>
              {wards.map((item) => (
                <option key={item} value={item}>
                  Ward {item}
                </option>
              ))}
            </select>
          </label>
        </div>

        {errorMessage && (
          <p
            aria-live="polite"
            className="m-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            role="alert"
          >
            {errorMessage}
          </p>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="bg-white text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Project</th>
                <th className="px-5 py-3 font-semibold">Municipality / ward</th>
                <th className="px-5 py-3 font-semibold">Allocated</th>
                <th className="px-5 py-3 font-semibold">Remaining</th>
                <th className="px-5 py-3 font-semibold">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td className="px-5 py-8 text-center text-slate-500" colSpan={5}>
                    Loading budget allocations…
                  </td>
                </tr>
              ) : visibleBudgets.length === 0 ? (
                <tr>
                  <td className="px-5 py-8 text-center text-slate-500" colSpan={5}>
                    No budget allocations match these filters.
                  </td>
                </tr>
              ) : (
                visibleBudgets.map((budget) => (
                  <tr className="align-middle" key={budget.id}>
                    <td className="px-5 py-4">
                      <p className="font-semibold text-slate-900">
                        {budget.projectName}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {budget.department} · FY {budget.fiscalYear}
                      </p>
                    </td>
                    <td className="px-5 py-4 text-slate-700">
                      {budget.municipality} · Ward {budget.ward}
                    </td>
                    <td className="px-5 py-4 font-medium text-slate-800">
                      {formatCurrency(budget.allocatedAmount)}
                    </td>
                    <td className="px-5 py-4 font-medium text-slate-800">
                      {formatCurrency(budget.remainingAmount)}
                    </td>
                    <td className="px-5 py-4">
                      <button
                        aria-expanded={selectedProjectId === budget.id}
                        className="rounded-lg border border-[#c6d9d4] bg-[#f1f7f5] px-3 py-2 text-xs font-bold text-[#123b36] hover:bg-[#e6f0ed]"
                        onClick={() => {
                          const nextProjectId =
                            selectedProjectId === budget.id ? '' : budget.id;
                          setSelectedProjectId(nextProjectId);
                          setTimeline(null);
                          setTimelineError('');
                          setIsTimelineLoading(nextProjectId !== '');
                          setReportDescription('');
                          setReportPhotoUrl('');
                          setReportWard('');
                          setReportConfirmed(false);
                          setReportError('');
                        }}
                        type="button"
                      >
                        {selectedProjectId === budget.id ? 'Close' : 'Inspect'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {selectedProjectId && (
          <div className="border-t border-slate-200 bg-slate-50/60 p-5">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <h3 className="font-bold text-slate-900">Project lifecycle</h3>
              {(localDisputeStatus[selectedProjectId] === 'DISPUTED' ||
                timeline?.project.disputeStatus === 'DISPUTED') && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                  ⚠ DISPUTED
                </span>
              )}
            </div>
            {isTimelineLoading ? (
              <p className="mt-3 text-sm text-slate-500">
                Loading project lifecycle…
              </p>
            ) : timelineError ? (
              <p className="mt-3 text-sm text-rose-800" role="alert">
                {timelineError}
              </p>
            ) : timeline ? (
              <>
                <div className="grid gap-5 lg:grid-cols-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">
                      {timeline.project.status.replaceAll('_', ' ')} ·{' '}
                      {timeline.project.projectName}
                    </p>
                    <ol className="mt-3 space-y-3">
                      {timeline.lifecycle.map((event) => (
                        <li
                          className="border-l-2 border-emerald-300 pl-3"
                          key={event.contract.id}
                        >
                          <p className="text-sm font-semibold text-slate-800">
                            Tender awarded to {event.contract.winningSupplier.companyName}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {formatDate(event.occurredAt)} ·{' '}
                            {formatCurrency(event.contract.contractAmount)}
                          </p>
                        </li>
                      ))}
                      {timeline.lifecycle.length === 0 && (
                        <li className="text-sm text-slate-500">
                          No awarded tenders are recorded for this project.
                        </li>
                      )}
                    </ol>
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-800">
                      Blocked attempt history
                    </h4>
                    <ol className="mt-3 space-y-3">
                      {timeline.blockedAttempts.map((attempt) => (
                        <li
                          className="border-l-2 border-rose-300 pl-3"
                          key={attempt.id}
                        >
                          <p className="text-sm font-semibold text-rose-800">
                            Tender award blocked
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {formatDate(attempt.occurredAt)} · {attempt.action}
                          </p>
                        </li>
                      ))}
                      {timeline.blockedAttempts.length === 0 && (
                        <li className="text-sm text-slate-500">
                          No blocked attempts are recorded for this project.
                        </li>
                      )}
                    </ol>
                  </div>
                </div>

                {/* Report discrepancy form */}
                <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                  <h4 className="text-sm font-bold text-amber-900">
                    Report a discrepancy
                  </h4>
                  <p className="mt-1 text-xs text-amber-800">
                    Describe what you observed on the ground. No personal
                    information is collected or stored.
                  </p>

                  {reportConfirmed ? (
                    <div
                      aria-live="polite"
                      className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
                      role="status"
                    >
                      <p className="font-bold">Report submitted.</p>
                      <p className="mt-1 text-xs">
                        This project is now marked{' '}
                        <span className="font-semibold">DISPUTED</span>. Thank
                        you for helping hold public spending accountable.
                      </p>
                    </div>
                  ) : (
                    <form
                      className="mt-4 space-y-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleReport(selectedProjectId);
                      }}
                    >
                      <label className="grid gap-1 text-xs font-semibold text-amber-900">
                        Description{' '}
                        <span className="font-normal text-amber-700">
                          (required · max 1000 characters)
                        </span>
                        <textarea
                          className="min-h-20 rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
                          disabled={reportSubmitting}
                          maxLength={1000}
                          onChange={(e) => setReportDescription(e.target.value)}
                          placeholder="Describe the discrepancy you observed…"
                          required
                          value={reportDescription}
                        />
                      </label>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="grid gap-1 text-xs font-semibold text-amber-900">
                          Photo URL{' '}
                          <span className="font-normal text-amber-700">
                            (optional)
                          </span>
                          <input
                            className="min-h-9 rounded-lg border border-amber-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
                            disabled={reportSubmitting}
                            onChange={(e) => setReportPhotoUrl(e.target.value)}
                            placeholder="https://…"
                            type="url"
                            value={reportPhotoUrl}
                          />
                        </label>
                        <label className="grid gap-1 text-xs font-semibold text-amber-900">
                          Ward{' '}
                          <span className="font-normal text-amber-700">
                            (optional)
                          </span>
                          <input
                            className="min-h-9 rounded-lg border border-amber-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
                            disabled={reportSubmitting}
                            maxLength={20}
                            onChange={(e) => setReportWard(e.target.value)}
                            placeholder="e.g. 4"
                            type="text"
                            value={reportWard}
                          />
                        </label>
                      </div>

                      {reportError && (
                        <p
                          aria-live="polite"
                          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
                          role="alert"
                        >
                          {reportError}
                        </p>
                      )}

                      <button
                        className="min-h-9 rounded-lg border border-amber-400 bg-amber-600 px-4 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                        disabled={reportSubmitting || reportDescription.trim().length === 0}
                        type="submit"
                      >
                        {reportSubmitting ? 'Submitting…' : 'Submit report'}
                      </button>
                    </form>
                  )}
                </div>
              </>
            ) : null}
          </div>
        )}
      </article>

      <section
        aria-labelledby="blocked-alerts-heading"
        className="rounded-2xl border border-rose-200 bg-white shadow-sm"
      >
        <div className="flex items-start gap-3 border-b border-rose-100 px-5 py-4">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-rose-100 text-lg"
          >
            !
          </span>
          <div>
            <h2
              className="font-bold text-slate-950"
              id="blocked-alerts-heading"
            >
              Blocked alerts notification
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Recent tender attempts stopped by the platform safeguards.
            </p>
          </div>
          <span className="ml-auto rounded-full bg-rose-100 px-2.5 py-1 text-xs font-bold text-rose-800">
            {alerts.length} recent
          </span>
        </div>
        <div aria-live="polite" className="divide-y divide-rose-50">
          {alerts.length === 0 ? (
            <p className="px-5 py-4 text-sm text-slate-500">
              No blocked tender attempts have been reported.
            </p>
          ) : (
            alerts.map((alert) => (
              <article className="px-5 py-4" key={alert.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-bold text-rose-800">
                    Tender award blocked · {alert.projectName}
                  </h3>
                  <time className="text-xs text-slate-500">
                    {formatDate(alert.occurredAt)}
                  </time>
                </div>
                <p className="mt-1 text-sm text-slate-700">
                  Attempted amount: {formatCurrency(alert.contractAmount)}
                </p>
                {alert.flagReasons.length > 0 && (
                  <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-slate-600">
                    {alert.flagReasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                )}
              </article>
            ))
          )}
        </div>
      </section>
    </section>
  );
}
