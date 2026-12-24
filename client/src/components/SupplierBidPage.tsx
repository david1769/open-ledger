import { useEffect, useState, type FormEvent } from 'react';
import {
  apiClient,
  type BudgetAllocation,
  type TenderDraftResult,
  type TenderEvaluation,
} from '../api/client';
import { useAuth } from '../auth/useAuth';

const currencyFormatter = new Intl.NumberFormat('en-ZA', {
  style: 'currency',
  currency: 'ZAR',
  maximumFractionDigits: 0,
});

function formatCurrency(value: string | number): string {
  const amount = Number(value);
  return Number.isFinite(amount) ? currencyFormatter.format(amount) : '—';
}

export function SupplierBidPage() {
  const { user } = useAuth();
  const [budgets, setBudgets] = useState<BudgetAllocation[]>([]);
  const [budgetId, setBudgetId] = useState('');
  const [amount, setAmount] = useState('');
  const [unitRate, setUnitRate] = useState('');
  const [docUrl, setDocUrl] = useState('');

  const [isLoadingBudgets, setIsLoadingBudgets] = useState(true);
  const [isChecking, setIsChecking] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [evaluation, setEvaluation] = useState<TenderEvaluation | null>(null);
  const [result, setResult] = useState<TenderDraftResult | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let active = true;
    apiClient
      .getPublicBudgets()
      .then((data) => {
        if (active) {
          setBudgets(data);
          if (data.length > 0) setBudgetId(data[0].id);
        }
      })
      .catch((err: unknown) => {
        if (active)
          setErrorMessage(
            err instanceof Error ? err.message : 'Failed to load allocations.',
          );
      })
      .finally(() => {
        if (active) setIsLoadingBudgets(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedBudget = budgets.find((b) => b.id === budgetId);

  function resetForm() {
    setEvaluation(null);
    setResult(null);
    setErrorMessage('');
  }

  async function handleCheck(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setIsChecking(true);
    resetForm();
    try {
      const ev = await apiClient.evaluateTender({
        budgetAllocationId: budgetId,
        contractAmount: amount,
        benchmarkAmount: unitRate,
      });
      setEvaluation(ev);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gatekeeper check failed.',
      );
    } finally {
      setIsChecking(false);
    }
  }

  async function handleSubmit() {
    setIsSubmitting(true);
    setErrorMessage('');
    try {
      const res = await apiClient.submitBid({
        budgetId,
        amount,
        unitRate,
        ...(docUrl.trim() ? { docUrl: docUrl.trim() } : {}),
      });
      setResult(res);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Bid submission failed.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby="supplier-bid-heading"
      className="mt-8 space-y-5"
    >
      <header>
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-[#356a61]">
          Supplier portal · Direct bid submission
        </p>
        <h2
          className="text-2xl font-bold tracking-tight text-slate-950"
          id="supplier-bid-heading"
        >
          Submit a bid
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Select a budget allocation, provide your total bid amount and unit
          rate, and optionally attach a document URL. Run the automated
          gatekeeper checks before submitting for official review.
        </p>
      </header>

      {errorMessage && (
        <div
          aria-live="polite"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          role="alert"
        >
          {errorMessage}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        {/* Bid form */}
        <form
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          onSubmit={(e) => void handleCheck(e)}
        >
          <div className="mb-5 flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#e8f1ef] text-lg">
              📋
            </span>
            <div>
              <h3 className="font-bold text-slate-900">Bid details</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Submitting as: {user?.fullName ?? 'Supplier'} · CIPC{' '}
                {user?.cipcNumber ?? 'not linked'}
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
              Budget allocation
              <select
                className="min-h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900"
                disabled={isLoadingBudgets}
                onChange={(e) => {
                  setBudgetId(e.target.value);
                  resetForm();
                }}
                required
                value={budgetId}
              >
                <option value="" disabled>
                  {isLoadingBudgets ? 'Loading…' : 'Choose an allocation'}
                </option>
                {budgets.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.projectName} · Ward {b.ward} · remaining{' '}
                    {formatCurrency(b.remainingAmount)}
                  </option>
                ))}
              </select>
            </label>

            {selectedBudget && (
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                {selectedBudget.municipality} · Ward {selectedBudget.ward} ·
                available {formatCurrency(selectedBudget.remainingAmount)}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
                Total bid amount (ZAR)
                <input
                  className="min-h-11 rounded-lg border border-slate-200 px-3 text-sm text-slate-900"
                  min="0.01"
                  onChange={(e) => {
                    setAmount(e.target.value);
                    resetForm();
                  }}
                  placeholder="e.g. 850 000"
                  required
                  step="0.01"
                  type="number"
                  value={amount}
                />
              </label>
              <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
                Unit rate / benchmark (ZAR)
                <input
                  className="min-h-11 rounded-lg border border-slate-200 px-3 text-sm text-slate-900"
                  min="0.01"
                  onChange={(e) => {
                    setUnitRate(e.target.value);
                    resetForm();
                  }}
                  placeholder="e.g. 800 000"
                  required
                  step="0.01"
                  type="number"
                  value={unitRate}
                />
              </label>
            </div>

            <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
              Supporting document URL{' '}
              <span className="font-normal text-slate-400">(optional)</span>
              <input
                className="min-h-11 rounded-lg border border-slate-200 px-3 text-sm text-slate-900"
                onChange={(e) => {
                  setDocUrl(e.target.value);
                  resetForm();
                }}
                placeholder="https://…"
                type="url"
                value={docUrl}
              />
            </label>

            <button
              className="min-h-11 w-full rounded-xl bg-[#123b36] px-4 text-sm font-bold text-white hover:bg-[#0e302c] disabled:cursor-not-allowed disabled:opacity-50"
              disabled={
                isLoadingBudgets ||
                isChecking ||
                isSubmitting ||
                !budgetId ||
                !amount ||
                !unitRate
              }
              type="submit"
            >
              {isChecking ? 'Running checks…' : 'Run gatekeeper checks'}
            </button>
          </div>
        </form>

        {/* Results panel */}
        <section
          aria-labelledby="bid-results-heading"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="mb-4 flex items-center gap-3 rounded-xl bg-[#123b36] px-4 py-3 text-white">
            <span aria-hidden="true" className="text-xl">⚙</span>
            <div>
              <h3 className="font-bold" id="bid-results-heading">
                Automated gatekeeper check
              </h3>
              <p className="mt-0.5 text-xs text-emerald-100">
                CIPC · PERSAL · pricing · collusion · budget
              </p>
            </div>
          </div>

          {!evaluation && !result ? (
            <p className="rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
              Complete the form and run checks to see results.
            </p>
          ) : result ? (
            result.created ? (
              <div
                aria-live="polite"
                className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-4 text-sm text-emerald-900"
                role="status"
              >
                <p className="font-black">BID SUBMITTED · AWAITING SIGN-OFF</p>
                <p className="mt-1 text-xs leading-5">
                  Your bid is in the official approval queue. Funds are reserved
                  only after all required sign-offs are complete.
                </p>
                {result.contract && (
                  <p className="mt-2 text-xs text-emerald-700">
                    Contract ID: {result.contract.id}
                  </p>
                )}
              </div>
            ) : (
              <div
                aria-live="assertive"
                className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-4 text-sm text-rose-900"
                role="alert"
              >
                <p className="font-black">BID BLOCKED</p>
                {result.flagReasons.length > 0 && (
                  <ul className="mt-2 list-inside list-disc space-y-1 text-xs">
                    {result.flagReasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                )}
              </div>
            )
          ) : evaluation ? (
            <>
              <ul className="space-y-2">
                {evaluation.checks.map((check) => (
                  <li
                    className={`rounded-lg border px-3 py-3 ${
                      check.passed
                        ? 'border-emerald-100 bg-emerald-50/70'
                        : 'border-rose-100 bg-rose-50/70'
                    }`}
                    key={check.key}
                  >
                    <div className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 font-bold ${
                          check.passed ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {check.passed ? '✓' : '×'}
                      </span>
                      <div>
                        <p className="text-sm font-bold text-slate-800">
                          {check.label}
                        </p>
                        <p className="mt-1 text-xs leading-5 text-slate-600">
                          {check.details}
                        </p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-semibold text-slate-700">
                  Risk score:{' '}
                  <span className="font-bold">{evaluation.riskScore}/100</span>
                </p>
                {evaluation.approved && (
                  <button
                    className="min-h-10 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                    disabled={isSubmitting}
                    onClick={() => void handleSubmit()}
                    type="button"
                  >
                    {isSubmitting ? 'Submitting…' : 'Submit bid for review'}
                  </button>
                )}
              </div>

              {!evaluation.approved && evaluation.flagReasons.length > 0 && (
                <div
                  aria-live="assertive"
                  className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-4 text-sm text-rose-900"
                  role="alert"
                >
                  <p className="font-black">BID BLOCKED</p>
                  <ul className="mt-2 list-inside list-disc space-y-1 text-xs">
                    {evaluation.flagReasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : null}
        </section>
      </div>

      {/* M-of-N sign-off notice */}
      <aside className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
        <span className="font-semibold text-slate-800">
          Approval threshold:
        </span>{' '}
        Bids over R 1 000 000 require sign-offs from a{' '}
        <span className="font-semibold">Procurement Officer</span>,{' '}
        <span className="font-semibold">Bid Adjudication Committee</span>, and{' '}
        <span className="font-semibold">CFO Approver</span> before disbursement.
        Lower-value bids require CFO sign-off only.
      </aside>
    </section>
  );
}
