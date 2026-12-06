import { ProcurementService } from './procurement.service';
import type { AuthenticatedUser } from '../auth/roles.decorator';
import type { PrismaService } from '../prisma/prisma.service';
import type { FraudDetectionService } from '../fraud-detection/fraud-detection.service';
import type { AuditLedgerService } from '../audit-ledger/audit-ledger.service';

describe('ProcurementService', () => {
  const prismaMock = {
    executeWithRetry: jest.fn(
      (operation: () => Promise<unknown>) => operation(),
    ),
    budgetAllocation: {
      findUnique: jest.fn(),
    },
    supplier: {
      findUnique: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const fraudDetectionMock = {
    evaluateTenderAward: jest.fn(),
  };
  const auditLedgerMock = {
    logAction: jest.fn(),
  };
  const service = new ProcurementService(
    prismaMock as unknown as PrismaService,
    fraudDetectionMock as unknown as FraudDetectionService,
    auditLedgerMock as unknown as AuditLedgerService,
  );
  const user: AuthenticatedUser = {
    id: 'supplier-user-1',
    sub: 'supplier-user-1',
    email: 'supplier@example.test',
    fullName: 'Demo Supplier',
    role: 'SUPPLIER',
    municipalityCode: null,
    cipcNumber: '2024/123456/07',
    persalCleared: false,
  };
  const input = {
    budgetAllocationId: 'allocation-1',
    contractAmount: '100',
    benchmarkAmount: '100',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prismaMock.budgetAllocation.findUnique.mockResolvedValue({
      id: input.budgetAllocationId,
      remainingAmount: 1000,
      municipalityCode: 'TSH',
    });
    prismaMock.supplier.findUnique.mockResolvedValue({
      id: 'supplier-1',
      companyName: 'Demo Supplier Ltd',
    });
    fraudDetectionMock.evaluateTenderAward.mockResolvedValue({
      approved: false,
      riskScore: 40,
      flagReasons: ['A supplier director is listed as a PERSAL employee.'],
      checks: [],
    });
  });

  it('audits a flagged tender and does not create a contract', async () => {
    const result = await service.createDraft(user, input);

    expect(result.created).toBe(false);
    expect(result.riskScore).toBe(40);
    expect(auditLedgerMock.logAction).toHaveBeenCalledWith(
      user.id,
      'TENDER_AWARD_BLOCKED',
      expect.objectContaining({ riskScore: 40 }),
    );
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });
});
