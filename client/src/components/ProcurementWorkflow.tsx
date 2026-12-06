import { useEffect, useState, type FormEvent } from 'react';
import {
  apiClient,
  type BudgetAllocation,
  type TenderDraft,
  type TenderEvaluation,
} from '../api/client';
import { useAuth } from '../auth/useAuth';

interface ProcurementWorkflowProps {
  onTenderSubmitted?: () => void;
}

const currencyFormatter = new Intl.NumberFormat('en-ZA', {
  style: 'currency',
  currency: 'ZAR',
  maximumFractionDigits: 0,
});

function formatCurrency(value: string | number): string {
  const amount = Number(value);
  return Number.isFinite(amount) ? currencyFormatter.format(amount) : '—';
}

export function ProcurementWorkflow({
  onTenderSubmitted,
}: ProcurementWorkflowProps) {
  const { user } = useAuth();
  const [budgets, setBudgets] = useState<BudgetAllocation[]>([]);
  const [draft, setDraft] = useState<TenderDraft>({
    budgetAllocationId: '',
    contractAmount: '',
    benchmarkAmount: '',
  });
  const [evaluation, setEvaluation] = useState<TenderEvaluation | null>(null);
  const [awardState, setAwardState] = useState<
    'idle' | 'submitted' | 'blocked'
  >('idle');
  const [isLoading, setIsLoading] = useState(true);
  const [isChecking, setIsChecking] = useState(false);
  const [isAwarding, setIsAwarding] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let active = true;

    async function loadOptions(): Promise<void> {
      try {
        const allocations = await apiClient.getPublicBudgets();
        if (active) {
          setBudgets(allocations);
          setDraft((current) => ({
            ...current,
            budgetAllocationId:
              current.budgetAllocationId || allocations[0]?.id || '',
          }));
        }
      } catch (error) {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'Unable to load tender options.',
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void loadOptions();
    return () => {
      active = false;
    };
  }, []);

  const selectedBudget = budgets.find(
    (budget) => budget.id === draft.budgetAllocationId,
  );
  function updateDraft<Key extends keyof TenderDraft>(
    key: Key,
    value: TenderDraft[Key],
  ): void {
    setDraft((current) => ({ ...current, [key]: value }));
    setEvaluation(null);
    setAwardState('idle');
    setErrorMessage('');
  }

  async function runGatekeeperChecks(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsChecking(true);
    setEvaluation(null);
    setAwardState('idle');
    setErrorMessage('');
    try {
      const result = await apiClient.evaluateTender(draft);
      setEvaluation(result);
      if (!result.approved) {
        setAwardState('blocked');
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to run the automated gatekeeper checks.',
      );
    } finally {
      setIsChecking(false);
    }
  }

  async function submitTender(): Promise<void> {
    setIsAwarding(true);
    setErrorMessage('');
    try {
      const result = await apiClient.createTenderDraft(draft);
      setEvaluation(result);
      if (result.created) {
        setAwardState('submitted');
        onTenderSubmitted?.();
      } else {
        setAwardState('blocked');
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to submit the tender.',
      );
    } finally {
      setIsAwarding(false);
    }
  }

  return (
    <section
      aria-labelledby="procurement-workflow-heading"
      className="mt-8 space-y-5"
    >
      <header>
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-[#356a61]">
          Supplier submission flow
        </p>
        <h2
          className="text-2xl font-bold tracking-tight text-slate-950"
          id="procurement-workflow-heading"
        >
          Submit a tender for review
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Choose a public allocation, prepare your tender values, run the
          gatekeeper checks, then submit an eligible tender for independent
          municipal review.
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
        <form
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          onSubmit={(event) => void runGatekeeperChecks(event)}
        >
          <div className="mb-5 flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#e8f1ef] text-lg">
              📄
            </span>
            <div>
              <h3 className="font-bold text-slate-900">Tender submission</h3>
              <p className="mt-1 text-xs text-slate-500">
                Submitted tenders wait for independent institutional sign-off.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
              Select budget allocation
              <select
                className="min-h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900"
                disabled={isLoading || budgets.length === 0}
                onChange={(event) =>
                  updateDraft('budgetAllocationId', event.target.value)
                }
                required
                value={draft.budgetAllocationId}
              >
                <option value="" disabled>
                  {isLoading ? 'Loading allocations…' : 'Choose an allocation'}
                </option>
                {budgets.map((budget) => (
                  <option key={budget.id} value={budget.id}>
                    {budget.projectName} · Ward {budget.ward} · remaining{' '}
                    {formatCurrency(budget.remainingAmount)}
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

            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              Submitting supplier: {user?.fullName ?? 'Signed-in supplier'} ·
              CIPC {user?.cipcNumber ?? 'not linked'}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
                Contract amount (ZAR)
                <input
                  className="min-h-11 rounded-lg border border-slate-200 px-3 text-sm text-slate-900"
                  min="0.01"
                  onChange={(event) =>
                    updateDraft('contractAmount', event.target.value)
                  }
                  placeholder="e.g. 850000"
                  required
                  step="0.01"
                  type="number"
                  value={draft.contractAmount}
                />
              </label>
              <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
                Treasury benchmark (ZAR)
                <input
                  className="min-h-11 rounded-lg border border-slate-200 px-3 text-sm text-slate-900"
                  min="0.01"
                  onChange={(event) =>
                    updateDraft('benchmarkAmount', event.target.value)
                  }
                  placeholder="e.g. 800000"
                  required
                  step="0.01"
                  type="number"
                  value={draft.benchmarkAmount}
                />
              </label>
            </div>
            <p className="text-xs leading-5 text-slate-500">
              Benchmark is entered for this demo; connect an approved Treasury
              price source before using this as an operational decision tool.
            </p>

            <button
              className="min-h-11 w-full rounded-xl bg-[#123b36] px-4 text-sm font-bold text-white hover:bg-[#0e302c] disabled:cursor-not-allowed disabled:opacity-50"
              disabled={isLoading || isChecking || isAwarding || budgets.length === 0}
              type="submit"
            >
              {isChecking ? 'Running gatekeeper checks…' : 'Run automated gatekeeper checks'}
            </button>
          </div>
        </form>

        <section
          aria-labelledby="gatekeeper-heading"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="mb-4 flex items-center gap-3 rounded-xl bg-[#123b36] px-4 py-3 text-white">
            <span aria-hidden="true" className="text-xl">
              ⚙
            </span>
            <div>
              <h3 className="font-bold" id="gatekeeper-heading">
                Automated gatekeeper check
              </h3>
              <p className="mt-0.5 text-xs text-emerald-100">
                CIPC · PERSAL · pricing · collusion · budget
              </p>
            </div>
          </div>

          {!evaluation ? (
            <p className="rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
              Complete the draft and run the checks to see each result.
            </p>
          ) : (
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
                  Cumulative risk score:{' '}
                  <span className="font-bold">{evaluation.riskScore}/100</span>
                </p>
                {evaluation.approved && awardState === 'idle' && (
                  <button
                    className="min-h-10 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                    disabled={isAwarding || isChecking}
                    onClick={() => void submitTender()}
                    type="button"
                  >
                    {isAwarding ? 'Submitting tender…' : 'Submit tender for review'}
                  </button>
                )}
              </div>
            </>
          )}

          {awardState === 'submitted' && (
            <div
              aria-live="polite"
              className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-4 text-sm text-emerald-900"
              role="status"
            >
              <p className="font-black">TENDER SUBMITTED · AWAITING SIGN-OFF</p>
              <p className="mt-1 text-xs leading-5">
                The tender is awaiting municipal approval. Funds are not
                deducted unless the authorized approvals are complete.
              </p>
            </div>
          )}

          {awardState === 'blocked' && (
            <div
              aria-live="assertive"
              className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-4 text-sm text-rose-900"
              role="alert"
            >
              <p className="font-black">TENDER SUBMISSION BLOCKED</p>
              {evaluation && evaluation.flagReasons.length > 0 && (
                <ul className="mt-2 list-inside list-disc space-y-1 text-xs">
                  {evaluation.flagReasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
