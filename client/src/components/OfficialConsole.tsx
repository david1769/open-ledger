import { useCallback, useEffect, useState } from 'react';
import {
  apiClient,
  type ProcurementContract,
  type UserRole,
} from '../api/client';
import { useAuth } from '../auth/useAuth';

const REQUIRED_SIGNOFF_ROLES: UserRole[] = [
  'PROCUREMENT_OFFICER',
  'BID_ADJUDICATION_COMMITTEE',
  'CFO_APPROVER',
];

const ROLE_LABELS: Record<UserRole, string> = {
  CITIZEN: 'Public Citizen',
  SUPPLIER: 'Supplier',
  PROCUREMENT_OFFICER: 'Procurement Officer',
  BID_ADJUDICATION_COMMITTEE: 'Bid Adjudication Committee',
  CFO_APPROVER: 'CFO Approver',
  AGSA_AUDITOR: 'AGSA Auditor',
};

function isHighValue(contract: ProcurementContract): boolean {
  return Number(contract.contractAmount) > 1_000_000;
}

export function OfficialConsole({
  onAwardCleared,
}: {
  onAwardCleared?: () => void;
}) {
  const { user } = useAuth();
  const [contracts, setContracts] = useState<ProcurementContract[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyContractId, setBusyContractId] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');

  const loadContracts = useCallback(async (showLoading: boolean) => {
    if (showLoading) {
      setIsLoading(true);
    }
    try {
      setContracts(await apiClient.getContracts());
      setErrorMessage('');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to load contracts.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiClient
      .getContracts()
      .then((result) => {
        if (active) {
          setContracts(result);
          setErrorMessage('');
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Unable to load contracts.',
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
  }, []);

  async function refreshContracts(): Promise<void> {
    await loadContracts(true);
  }

  async function signOff(contractId: string): Promise<void> {
    setBusyContractId(contractId);
    setErrorMessage('');
    setNotice('');
    try {
      await apiClient.signOffContract(contractId);
      setNotice('Your role-based sign-off has been recorded.');
      await refreshContracts();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to record sign-off.',
      );
    } finally {
      setBusyContractId('');
    }
  }

  async function clearForAward(contractId: string): Promise<void> {
    setBusyContractId(contractId);
    setErrorMessage('');
    setNotice('');
    try {
      const result = await apiClient.clearContract(contractId);
      if (result.cleared) {
        onAwardCleared?.();
      }
      setNotice(
        result.cleared
          ? 'Approval complete; the award is recorded and allocation deducted.'
          : 'Clearance blocked because the allocation no longer has sufficient funds.',
      );
      await refreshContracts();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to clear this tender.',
      );
    } finally {
      setBusyContractId('');
    }
  }

  return (
    <section
      aria-labelledby="official-console-heading"
      className="mt-8 space-y-5"
    >
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-[#356a61]">
            Institutional procurement controls
          </p>
          <h2
            className="text-2xl font-bold tracking-tight text-slate-950"
            id="official-console-heading"
          >
            Contract approval console
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            {user?.role === 'AGSA_AUDITOR'
              ? 'Read-only oversight across all municipalities.'
              : `Municipal scope: ${user?.municipalityCode ?? 'not assigned'}.`}
          </p>
        </div>
        <button
          className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700"
          disabled={isLoading}
          onClick={() => void refreshContracts()}
          type="button"
        >
          Refresh contracts
        </button>
      </header>

      {errorMessage && (
        <p
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
          role="alert"
        >
          {errorMessage}
        </p>
      )}
      {notice && (
        <p
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          role="status"
        >
          {notice}
        </p>
      )}

      {isLoading ? (
        <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading approval queue…
        </p>
      ) : contracts.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No contracts are awaiting review in this scope.
        </p>
      ) : (
        <div className="space-y-4">
          {contracts.map((contract) => {
            const requiredRoles = isHighValue(contract)
              ? REQUIRED_SIGNOFF_ROLES
              : (['CFO_APPROVER'] as UserRole[]);
            const signedRoles = new Set(
              contract.approvalSignatures.map((signature) => signature.signerRole),
            );
            const canSign =
              user !== null &&
              requiredRoles.includes(user.role) &&
              !signedRoles.has(user.role) &&
              contract.status === 'PENDING_APPROVAL' &&
              contract.createdByUserId !== user.id;
            const approvalsComplete = requiredRoles.every((role) =>
              signedRoles.has(role),
            );
            const canClear =
              user?.role === 'CFO_APPROVER' &&
              approvalsComplete &&
              contract.status === 'PENDING_APPROVAL' &&
              contract.createdByUserId !== user.id;

            return (
              <article
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                key={contract.id}
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row">
                  <div>
                    <h3 className="font-bold text-slate-950">
                      {contract.budgetAllocation.projectName}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {contract.winningSupplier.companyName} · Ward{' '}
                      {contract.budgetAllocation.ward} ·{' '}
                      {contract.budgetAllocation.municipality}
                    </p>
                  </div>
                  <span className="h-fit rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
                    {contract.status.replaceAll('_', ' ')}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-700">
                  <span>
                    Contract: R{' '}
                    {Number(contract.contractAmount).toLocaleString('en-ZA')}
                  </span>
                  <span>Risk score: {contract.riskScore}/100</span>
                  <span>
                    Drafted by: {contract.createdByUser?.fullName ?? 'Unknown'}
                  </span>
                  {contract.unitRate !== null && contract.unitRate !== undefined && (
                    <span>
                      Unit rate: R{' '}
                      {Number(contract.unitRate).toLocaleString('en-ZA')}
                    </span>
                  )}
                  {contract.docUrl && (
                    <a
                      className="text-[#123b36] underline underline-offset-2 hover:text-[#0e302c]"
                      href={contract.docUrl}
                      rel="noreferrer"
                      target="_blank"
                    >
                      Supporting document ↗
                    </a>
                  )}
                </div>

                <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-slate-800">
                      {isHighValue(contract)
                        ? 'M-of-N approval · 3 distinct institutional roles'
                        : 'CFO clearance'}
                    </h4>
                    <span className="text-xs font-semibold text-slate-500">
                      {requiredRoles.filter((role) => signedRoles.has(role)).length}
                      /{requiredRoles.length} roles signed
                    </span>
                  </div>
                  <ul className="mt-3 grid gap-2 sm:grid-cols-3">
                    {requiredRoles.map((role) => {
                      const signature = contract.approvalSignatures.find(
                        (item) => item.signerRole === role,
                      );
                      return (
                        <li
                          className={`rounded-lg border px-3 py-2 text-xs ${
                            signature
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                          key={role}
                        >
                          <span className="font-bold">
                            {signature ? '✓ ' : '○ '}
                            {ROLE_LABELS[role]}
                          </span>
                          {signature && (
                            <span className="mt-1 block">
                              {signature.signer.fullName} ·{' '}
                              {new Date(signature.signedAt).toLocaleDateString(
                                'en-ZA',
                              )}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {canSign && (
                  <button
                    className="mt-4 min-h-10 rounded-lg bg-[#123b36] px-4 text-sm font-bold text-white disabled:opacity-50"
                    disabled={busyContractId === contract.id}
                    onClick={() => void signOff(contract.id)}
                    type="button"
                  >
                    {busyContractId === contract.id
                      ? 'Recording…'
                      : `Sign as ${ROLE_LABELS[user.role]}`}
                  </button>
                )}
                {canClear && (
                  <button
                    className="ml-2 mt-4 min-h-10 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white disabled:opacity-50"
                    disabled={busyContractId === contract.id}
                    onClick={() => void clearForAward(contract.id)}
                    type="button"
                  >
                    {busyContractId === contract.id
                      ? 'Clearing…'
                      : 'Clear and award contract'}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
