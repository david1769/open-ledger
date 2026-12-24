export type UserRole =
  | 'CITIZEN'
  | 'SUPPLIER'
  | 'PROCUREMENT_OFFICER'
  | 'BID_ADJUDICATION_COMMITTEE'
  | 'CFO_APPROVER'
  | 'AGSA_AUDITOR';

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  municipalityCode: string | null;
  cipcNumber: string | null;
  persalCleared: boolean;
}

export interface PublicSummary {
  totalBudgetAllocated: string | number;
  totalDisbursed: string | number;
  totalRandsSaved: string | number;
  activeProjectCount: number;
}

export interface AuditLedgerEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  previousHash: string;
  currentHash: string;
}

export interface BudgetAllocation {
  id: string;
  department: string;
  municipality: string;
  ward: string;
  projectName: string;
  allocatedAmount: string | number;
  remainingAmount: string | number;
  fiscalYear: number;
}

export interface PublicBlockedAlert {
  id: string;
  occurredAt: string;
  action: string;
  projectName: string;
  contractAmount: string | null;
  flagReasons: string[];
}

export interface ProjectTimeline {
  project: BudgetAllocation & { status: string; disputeStatus: string };
  lifecycle: {
    occurredAt: string;
    event: string;
    contract: {
      id: string;
      contractAmount: string | number;
      status: string;
      winningSupplier: { companyName: string };
    };
  }[];
  blockedAttempts: {
    id: string;
    occurredAt: string;
    actor: string;
    action: string;
  }[];
}

export interface SupplierSummary {
  id: string;
  companyName: string;
  cipcNumber: string;
  taxCompliant: boolean;
  isBlacklisted: boolean;
}

export interface TenderDraft {
  budgetAllocationId: string;
  contractAmount: string;
  benchmarkAmount: string;
}

export interface TenderEvaluation {
  approved: boolean;
  riskScore: number;
  flagReasons: string[];
  checks: {
    key: string;
    label: string;
    passed: boolean;
    details: string;
  }[];
}

export interface TenderDraftResult extends TenderEvaluation {
  created: boolean;
  contract?: {
    id: string;
    status: string;
    contractAmount: string | number;
    createdAt: string;
  };
}

export interface ApprovalSignature {
  id: string;
  signerUserId: string;
  signerRole: UserRole;
  signatureHash?: string;
  signedAt: string;
  signer: { fullName: string };
}

export interface ProcurementContract {
  id: string;
  contractAmount: string | number;
  benchmarkAmount: string | number;
  unitRate: string | number | null;
  docUrl: string | null;
  status: string;
  riskScore: number;
  flagReasons: unknown;
  createdAt: string;
  createdByUserId: string | null;
  createdByUser: { fullName: string; role: UserRole } | null;
  budgetAllocation: {
    id: string;
    projectName: string;
    municipality: string;
    municipalityCode: string | null;
    ward: string;
    remainingAmount: string | number;
  };
  winningSupplier: {
    id: string;
    companyName: string;
    cipcNumber: string;
  };
  approvalSignatures: ApprovalSignature[];
}

interface ApiErrorResponse {
  message?: string | string[];
}

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api/v1';
const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';
let activeDemoRole: UserRole | null = 'CITIZEN';

export function setActiveDemoRole(role: UserRole | null): void {
  activeDemoRole = role;
}

type RequestAccess = 'authenticated' | 'public';

async function request<T>(
  path: string,
  options: RequestInit = {},
  access: RequestAccess = 'authenticated',
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (DEMO_MODE && access === 'authenticated' && activeDemoRole) {
    headers.set('X-Demo-Role', activeDemoRole);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    credentials: access === 'public' ? 'omit' : 'include',
    headers,
  });

  const responseBody: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const body = responseBody as ApiErrorResponse | undefined;
    const message = Array.isArray(body?.message)
      ? body.message.join(', ')
      : body?.message;
    throw new ApiError(
      message || `Request failed with status ${response.status}.`,
      response.status,
    );
  }

  return responseBody as T;
}

/** Fetches the export endpoint and triggers a browser file download. */
export async function downloadAuditExport(
  format: 'csv' | 'json',
): Promise<void> {
  const headers = new Headers();
  headers.set('Accept', format === 'csv' ? 'text/csv' : 'application/json');
  if (DEMO_MODE && activeDemoRole) {
    headers.set('X-Demo-Role', activeDemoRole);
  }

  const response = await fetch(
    `${API_BASE_URL}/audit/export?format=${format}`,
    { credentials: 'include', headers },
  );

  if (!response.ok) {
    const body = await response.json().catch(() => undefined) as ApiErrorResponse | undefined;
    const message = Array.isArray(body?.message)
      ? body.message.join(', ')
      : body?.message;
    throw new ApiError(
      message || `Export failed with status ${response.status}.`,
      response.status,
    );
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `audit-ledger.${format}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export const apiClient = {
  login: (email: string, password: string) =>
    request<AuthenticatedUser>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  logout: () =>
    request<{ loggedOut: true }>('/auth/logout', { method: 'POST' }),
  getCurrentUser: () => request<AuthenticatedUser>('/auth/me'),
  getPublicSummary: () =>
    request<PublicSummary>('/public/summary', {}, 'public'),
  getPublicBudgets: (filters: { municipality?: string; ward?: string } = {}) => {
    const query = new URLSearchParams();
    if (filters.municipality) {
      query.set('municipality', filters.municipality);
    }
    if (filters.ward) {
      query.set('ward', filters.ward);
    }
    const search = query.size > 0 ? `?${query.toString()}` : '';
    return request<BudgetAllocation[]>(`/public/budgets${search}`, {}, 'public');
  },
  getPublicAlerts: () =>
    request<PublicBlockedAlert[]>('/public/alerts', {}, 'public'),
  getProjectTimeline: (id: string) =>
    request<ProjectTimeline>(
      `/public/projects/${encodeURIComponent(id)}/timeline`,
      {},
      'public',
    ),
  listSuppliers: () => request<SupplierSummary[]>('/procurement/suppliers'),
  evaluateTender: (draft: TenderDraft) =>
    request<TenderEvaluation>('/procurement/tenders/evaluate', {
      method: 'POST',
      body: JSON.stringify(draft),
    }),
  createTenderDraft: (draft: TenderDraft) =>
    request<TenderDraftResult>('/procurement/tenders/draft', {
      method: 'POST',
      body: JSON.stringify(draft),
    }),
  getContracts: () => request<ProcurementContract[]>('/procurement/contracts'),
  signOffContract: (id: string) =>
    request<ApprovalSignature>(
      `/procurement/contracts/${encodeURIComponent(id)}/sign-off`,
      { method: 'POST' },
    ),
  clearContract: (id: string) =>
    request<{ cleared: boolean; status: string }>(
      `/procurement/contracts/${encodeURIComponent(id)}/clearance`,
      { method: 'POST' },
    ),
  submitBid: (bid: {
    budgetId: string;
    amount: string;
    unitRate: string;
    docUrl?: string;
  }) =>
    request<TenderDraftResult>('/procurement/suppliers/bids', {
      method: 'POST',
      body: JSON.stringify(bid),
    }),
  reportDiscrepancy: (
    id: string,
    body: { description: string; photoUrl?: string; ward?: string },
  ) =>
    request<{ reported: boolean; status: string }>(
      `/public/projects/${encodeURIComponent(id)}/report`,
      { method: 'POST', body: JSON.stringify(body) },
      'public',
    ),
  getAuditLedger: () => request<AuditLedgerEntry[]>('/audit/ledger'),
  verifyAuditLedger: () => request<{ valid: boolean }>('/audit/ledger/verify'),
  tamperAuditLedgerEntry: (id: string) =>
    request<{ tampered: boolean; id: string }>(
      `/audit/demo/tamper/${encodeURIComponent(id)}`,
      { method: 'POST' },
    ),
  resetDemoData: () =>
    request<{ reset: boolean; message: string }>('/audit/demo/reset', {
      method: 'POST',
    }),
};
