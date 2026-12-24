import { useEffect, useRef, useState } from 'react';
import { ApiError, apiClient, downloadAuditExport, type AuditLedgerEntry } from '../api/client';

interface AuditorLedgerProps {
  className?: string;
}

function formatTimestamp(value: string): string {
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime())
    ? value
    : timestamp.toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' });
}

export function AuditorLedger({ className = '' }: AuditorLedgerProps) {
  const [entries, setEntries] = useState<AuditLedgerEntry[]>([]);
  const [integrityStatus, setIntegrityStatus] = useState<
    'checking' | 'valid' | 'invalid' | 'unavailable'
  >('checking');
  const [isLoading, setIsLoading] = useState(true);
  const [isTampering, setIsTampering] = useState(false);
  const [criticalAlert, setCriticalAlert] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [is503, setIs503] = useState(false);
  const [exportError, setExportError] = useState('');
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'json' | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const alertTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;

    async function loadLedger(): Promise<void> {
      try {
        const [ledger, integrity] = await Promise.all([
          apiClient.getAuditLedger(),
          apiClient.verifyAuditLedger(),
        ]);
        if (active) {
          setEntries(ledger);
          setIntegrityStatus(integrity.valid ? 'valid' : 'invalid');
          setErrorMessage('');
          setIs503(false);
        }
      } catch (error) {
        if (active) {
          setIntegrityStatus('unavailable');
          const is503Error = error instanceof ApiError && error.status === 503;
          setIs503(is503Error);
          setErrorMessage(
            is503Error
              ? ''
              : error instanceof Error
                ? error.message
                : 'Unable to load the audit ledger.',
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void loadLedger();

    return () => {
      active = false;
      if (alertTimeout.current) {
        clearTimeout(alertTimeout.current);
      }
    };
  }, [reloadKey]);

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

  async function simulateTampering(): Promise<void> {
    const target = entries[entries.length - 1];
    if (!target || isTampering) {
      return;
    }

    setIsTampering(true);
    setIntegrityStatus('checking');
    setErrorMessage('');
    setCriticalAlert(false);
    if (alertTimeout.current) {
      clearTimeout(alertTimeout.current);
    }

    try {
      await apiClient.tamperAuditLedgerEntry(target.id);
      const [updatedEntries, integrity] = await Promise.all([
        apiClient.getAuditLedger(),
        apiClient.verifyAuditLedger(),
      ]);
      setEntries(updatedEntries);
      setIntegrityStatus(integrity.valid ? 'valid' : 'invalid');

      if (!integrity.valid) {
        setCriticalAlert(true);
        alertTimeout.current = setTimeout(() => {
          setCriticalAlert(false);
        }, 8000);
      } else {
        setErrorMessage(
          'The record changed, but the ledger verification still reports a valid chain.',
        );
      }
    } catch (error) {
      setIntegrityStatus('unavailable');
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to simulate database tampering.',
      );
    } finally {
      setIsTampering(false);
    }
  }

  const integrityBanner =
    integrityStatus === 'checking'
      ? 'CHECKING CHAIN INTEGRITY…'
      : integrityStatus === 'valid'
        ? 'CHAIN INTEGRITY: 100% VALID'
        : integrityStatus === 'invalid'
          ? 'CHAIN INTEGRITY: INVALID'
          : 'CHAIN INTEGRITY: UNAVAILABLE';

  return (
    <section
      aria-labelledby="auditor-ledger-heading"
      className={className}
    >
      <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-[#356a61]">
            AGSA · Independent oversight
          </p>
          <h2
            className="text-2xl font-bold tracking-tight text-slate-950"
            id="auditor-ledger-heading"
          >
            Cryptographic audit ledger
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Append-only chronological record of audited system actions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            disabled={isLoading || exportingFormat !== null}
            onClick={() => void handleExport('csv')}
            type="button"
          >
            {exportingFormat === 'csv' ? 'Downloading…' : '↓ CSV'}
          </button>
          <button
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            disabled={isLoading || exportingFormat !== null}
            onClick={() => void handleExport('json')}
            type="button"
          >
            {exportingFormat === 'json' ? 'Downloading…' : '↓ JSON'}
          </button>
          <button
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:border-rose-400 hover:bg-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={isLoading || isTampering || entries.length === 0}
            onClick={() => void simulateTampering()}
            type="button"
          >
            {isTampering ? (
              <>
                <span
                  aria-hidden="true"
                  className="size-4 animate-spin rounded-full border-2 border-rose-200 border-t-white"
                />
                Simulating tamper…
              </>
            ) : (
              'Simulate Rogue DBA Database Tamper'
            )}
          </button>
        </div>
      </div>

      {is503 && (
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
            onClick={() => {
              setIsLoading(true);
              setIs503(false);
              setIntegrityStatus('checking');
              setReloadKey((k) => k + 1);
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
          className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          role="alert"
        >
          Export failed: {exportError}
        </div>
      )}

      <div
        aria-live="polite"
        className={`mb-4 rounded-xl border px-4 py-3 text-sm font-bold tracking-wide ${
          integrityStatus === 'invalid'
            ? 'border-rose-300 bg-rose-50 text-rose-900'
            : integrityStatus === 'valid'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-slate-200 bg-white text-slate-600'
        }`}
        role={integrityStatus === 'invalid' ? 'alert' : 'status'}
      >
        {integrityBanner}
      </div>

      {criticalAlert && (
        <div
          aria-live="assertive"
          className="mb-4 animate-pulse rounded-xl border-2 border-rose-500 bg-rose-700 px-4 py-4 text-center text-sm font-black tracking-[0.08em] text-white shadow-lg shadow-rose-200 sm:text-base"
          role="alert"
        >
          CRITICAL ALERT: DATA TAMPERING DETECTED
        </div>
      )}

      {errorMessage && (
        <div
          aria-live="polite"
          className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          role="alert"
        >
          {errorMessage}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="font-bold text-slate-900">Audit trail</h3>
            <p className="mt-1 text-xs text-slate-500">
              {isLoading
                ? 'Loading verified ledger entries…'
                : `${entries.length.toLocaleString('en-ZA')} chronological entries`}
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
            SHA-256 chain
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] border-collapse text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-[0.08em] text-slate-500">
              <tr>
                <th className="px-4 py-3 font-bold">ID</th>
                <th className="px-4 py-3 font-bold">Timestamp</th>
                <th className="px-4 py-3 font-bold">Actor</th>
                <th className="px-4 py-3 font-bold">Action</th>
                <th className="px-4 py-3 font-bold">Previous hash</th>
                <th className="px-4 py-3 font-bold">Current hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono text-slate-700">
              {isLoading ? (
                <tr>
                  <td
                    className="px-4 py-8 text-center text-slate-500"
                    colSpan={6}
                  >
                    Loading audit trail…
                  </td>
                </tr>
              ) : entries.length === 0 ? (
                <tr>
                  <td
                    className="px-4 py-8 text-center text-slate-500"
                    colSpan={6}
                  >
                    No audit entries are available to display or tamper with.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr className="align-top hover:bg-slate-50/80" key={entry.id}>
                    <td className="max-w-40 break-all px-4 py-3">{entry.id}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {formatTimestamp(entry.timestamp)}
                    </td>
                    <td className="max-w-40 break-words px-4 py-3">
                      {entry.actor}
                    </td>
                    <td className="max-w-56 break-words px-4 py-3">
                      {entry.action}
                    </td>
                    <td className="max-w-64 break-all px-4 py-3 text-[11px]">
                      {entry.previousHash}
                    </td>
                    <td className="max-w-64 break-all px-4 py-3 text-[11px]">
                      {entry.currentHash}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
