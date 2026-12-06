import { FraudDetectionService } from './fraud-detection.service';
import type { PrismaService } from '../prisma/prisma.service';

const supplierRecord = {
  id: 'supplier-1',
  cipcNumber: '2024/123456/07',
  isBlacklisted: false,
  taxCompliant: true,
  bankAccountHash: 'bank-hash-1',
  submissionIp: '192.0.2.10',
  directors: [{ saIdNumber: '8503201234088X' }],
};

describe('FraudDetectionService', () => {
  const prismaMock = {
    executeWithRetry: jest.fn(
      (operation: () => Promise<unknown>) => operation(),
    ),
    supplier: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
    persalEmployee: {
      findMany: jest.fn(),
    },
  };
  const service = new FraudDetectionService(
    prismaMock as unknown as PrismaService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    prismaMock.supplier.findUnique.mockResolvedValue({ ...supplierRecord });
    prismaMock.supplier.findMany.mockResolvedValue([]);
    prismaMock.persalEmployee.findMany.mockResolvedValue([]);
  });

  const evaluate = () =>
    service.evaluateTenderAward({
      supplierId: supplierRecord.id,
      contractAmount: 100,
      benchmarkAmount: 100,
    });

  it('approves a valid bid with no flagged checks', async () => {
    const result = await evaluate();

    expect(result.approved).toBe(true);
    expect(result.riskScore).toBe(0);
    expect(result.flagReasons).toEqual([]);
    expect(result.checks.every((check) => check.passed)).toBe(true);
  });

  it.each([
    {
      name: 'blacklisted supplier',
      supplier: { isBlacklisted: true },
      riskScore: 40,
      reason: 'Supplier is blacklisted.',
    },
    {
      name: 'tax-non-compliant supplier',
      supplier: { taxCompliant: false },
      riskScore: 25,
      reason: 'Supplier is not tax-compliant.',
    },
  ])('blocks a $name and reports its risk score', async ({
    supplier,
    riskScore,
    reason,
  }) => {
    prismaMock.supplier.findUnique.mockResolvedValue({
      ...supplierRecord,
      ...supplier,
    });

    const result = await evaluate();

    expect(result.approved).toBe(false);
    expect(result.riskScore).toBe(riskScore);
    expect(result.flagReasons).toContain(reason);
  });

  it('blocks a supplier director who matches a PERSAL employee', async () => {
    prismaMock.persalEmployee.findMany.mockResolvedValue([{ id: 'employee-1' }]);

    const result = await evaluate();

    expect(result.approved).toBe(false);
    expect(result.riskScore).toBe(40);
    expect(result.flagReasons).toContain(
      'A supplier director is listed as a PERSAL employee.',
    );
  });

  it('blocks bids priced more than 25 percent above the benchmark', async () => {
    const result = await service.evaluateTenderAward({
      supplierId: supplierRecord.id,
      contractAmount: 126,
      benchmarkAmount: 100,
    });

    expect(result.approved).toBe(false);
    expect(result.riskScore).toBe(25);
    expect(result.flagReasons).toContain(
      'Contract amount exceeds the Treasury benchmark by more than 25%.',
    );
  });

  it('blocks shared bank-account and submission-IP signals', async () => {
    prismaMock.supplier.findMany.mockResolvedValue([
      {
        bankAccountHash: supplierRecord.bankAccountHash,
        submissionIp: supplierRecord.submissionIp,
      },
    ]);

    const result = await evaluate();

    expect(result.approved).toBe(false);
    expect(result.riskScore).toBe(35);
    expect(result.flagReasons).toContain(
      'Supplier shares bank-account hash and submission IP with another registered supplier.',
    );
  });

  it('adds blacklisting and tax risk points independently', async () => {
    prismaMock.supplier.findUnique.mockResolvedValue({
      ...supplierRecord,
      isBlacklisted: true,
      taxCompliant: false,
    });

    const result = await evaluate();

    expect(result.approved).toBe(false);
    expect(result.riskScore).toBe(65);
  });
});
