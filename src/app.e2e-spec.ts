import { Prisma, type AuditLedgerEntry } from '@prisma/client';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request = require('supertest');
import { AppModule } from './app.module';
import { FraudDetectionService } from './fraud-detection/fraud-detection.service';
import { PrismaService } from './prisma/prisma.service';

type TestSignature = {
  id: string;
  signerUserId: string;
  signerRole: 'CFO_APPROVER';
  signatureHash: string;
  signedAt: Date;
};

type TestContract = {
  id: string;
  status: string;
  createdByUserId: string | null;
  budgetAllocationId: string;
  contractAmount: Prisma.Decimal;
  benchmarkAmount: Prisma.Decimal;
  riskScore: number;
  flagReasons: string[];
  budgetAllocation: {
    municipalityCode: string;
    remainingAmount: Prisma.Decimal;
  };
  approvalSignatures: TestSignature[];
};

const state: {
  ledgerEntries: AuditLedgerEntry[];
  contract: TestContract | null;
  signatures: TestSignature[];
  remainingAmount: Prisma.Decimal;
} = {
  ledgerEntries: [],
  contract: null,
  signatures: [],
  remainingAmount: new Prisma.Decimal('10000'),
};

const allocation = () => ({
  id: 'allocation-1',
  department: 'Public Works',
  municipality: 'City of Tshwane',
  municipalityCode: 'TSH',
  ward: '1',
  projectName: 'Demo road upgrade',
  allocatedAmount: new Prisma.Decimal('10000'),
  remainingAmount: state.remainingAmount,
  fiscalYear: 2026,
  tenderContracts: [],
});

const transaction = {
  $queryRaw: jest.fn().mockResolvedValue([{ lock_acquired: true }]),
  auditLedgerEntry: {
    findFirst: jest.fn(async () => {
      const entries = state.ledgerEntries;
      return entries.length > 0 ? entries[entries.length - 1] : null;
    }),
    create: jest.fn(async ({ data }: { data: Omit<AuditLedgerEntry, 'id'> }) => {
      const entry = {
        ...data,
        id: `ledger-${state.ledgerEntries.length + 1}`,
      };
      state.ledgerEntries.push(entry);
      return entry;
    }),
  },
  budgetAllocation: {
    findUnique: jest.fn(async () => ({
      id: 'allocation-1',
      remainingAmount: state.remainingAmount,
    })),
    updateMany: jest.fn(async () => {
      state.remainingAmount = state.remainingAmount.minus(
        state.contract?.contractAmount ?? 0,
      );
      return { count: 1 };
    }),
  },
  tenderContract: {
    create: jest.fn(
      async ({
        data,
      }: {
        data: {
          budgetAllocationId: string;
          createdByUserId: string;
          contractAmount: Prisma.Decimal;
          benchmarkAmount: Prisma.Decimal;
          riskScore: number;
          flagReasons: string[];
        };
      }) => {
        state.contract = {
          id: 'contract-1',
          status: 'PENDING_APPROVAL',
          createdByUserId: data.createdByUserId,
          budgetAllocationId: data.budgetAllocationId,
          contractAmount: data.contractAmount,
          benchmarkAmount: data.benchmarkAmount,
          riskScore: data.riskScore,
          flagReasons: data.flagReasons,
          budgetAllocation: {
            municipalityCode: 'TSH',
            remainingAmount: state.remainingAmount,
          },
          approvalSignatures: state.signatures,
        };
        return {
          id: state.contract.id,
          status: state.contract.status,
          contractAmount: state.contract.contractAmount,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
        };
      },
    ),
    findUnique: jest.fn(async () => {
      if (!state.contract) {
        return null;
      }
      return {
        ...state.contract,
        budgetAllocation: {
          municipalityCode: 'TSH',
          remainingAmount: state.remainingAmount,
        },
        approvalSignatures: state.signatures,
      };
    }),
    updateMany: jest.fn(async () => {
      if (state.contract) {
        state.contract.status = 'CLEARING';
      }
      return { count: 1 };
    }),
    update: jest.fn(async ({ data }: { data: { status: string } }) => {
      if (state.contract) {
        state.contract.status = data.status;
      }
      return state.contract;
    }),
  },
  approvalSignature: {
    create: jest.fn(
      async ({
        data,
      }: {
        data: Omit<TestSignature, 'id'>;
      }) => {
        const signature = {
          ...data,
          id: `signature-${state.signatures.length + 1}`,
        };
        state.signatures.push(signature);
        return signature;
      },
    ),
  },
};

const prismaMock = {
  executeWithRetry: jest.fn(
    async <T>(operation: () => Promise<T>): Promise<T> => operation(),
  ),
  $transaction: jest.fn(
    async <T>(operation: (tx: typeof transaction) => Promise<T>): Promise<T> =>
      operation(transaction),
  ),
  user: {
    findUnique: jest.fn(async ({ where }: { where: { email: string } }) => {
      const role = where.email.split('@')[0];
      const id = `user-${role}`;
      const rolesByEmail: Record<string, string> = {
        'citizen.demo': 'CITIZEN',
        'supplier.demo': 'SUPPLIER',
        'procurement.demo': 'PROCUREMENT_OFFICER',
        'committee.demo': 'BID_ADJUDICATION_COMMITTEE',
        'cfo.demo': 'CFO_APPROVER',
        'auditor.demo': 'AGSA_AUDITOR',
      };
      const resolvedRole = rolesByEmail[role];
      if (!resolvedRole) {
        return null;
      }
      return {
        id,
        email: where.email,
        fullName: role,
        role: resolvedRole,
        municipalityCode: 'TSH',
        cipcNumber: resolvedRole === 'SUPPLIER' ? '2024/123456/07' : null,
        saIdNumber: null,
        isActive: true,
      };
    }),
  },
  persalEmployee: {
    findUnique: jest.fn().mockResolvedValue(null),
  },
  budgetAllocation: {
    findMany: jest.fn(async () => [
      { id: 'allocation-1', projectName: 'Demo road upgrade' },
    ]),
    findFirst: jest.fn(async () => allocation()),
    findUnique: jest.fn(async () => ({
      id: 'allocation-1',
      remainingAmount: state.remainingAmount,
      municipalityCode: 'TSH',
    })),
    aggregate: jest.fn(async () => ({
      _sum: {
        allocatedAmount: new Prisma.Decimal('10000'),
        remainingAmount: state.remainingAmount,
      },
    })),
    count: jest.fn().mockResolvedValue(1),
  },
  auditLedgerEntry: {
    findMany: jest.fn(async () =>
      [...state.ledgerEntries].sort(
        (left, right) =>
          left.timestamp.getTime() - right.timestamp.getTime(),
      ),
    ),
  },
  supplier: {
    findUnique: jest.fn(async () => ({
      id: 'supplier-1',
      companyName: 'Demo Supplier Ltd',
    })),
    findMany: jest.fn().mockResolvedValue([]),
  },
};

describe('OpenLedger API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.DEMO_MODE = 'true';
    process.env.NODE_ENV = 'test';
    process.env.APPROVAL_SIGNATURE_SECRET =
      'e2e-test-approval-signing-secret-32';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(FraudDetectionService)
      .useValue({
        evaluateTenderAward: jest.fn(
          async ({
            contractAmount,
            benchmarkAmount,
          }: {
            contractAmount: Prisma.Decimal | number | string;
            benchmarkAmount: Prisma.Decimal | number | string;
          }) => {
            const inflated = new Prisma.Decimal(contractAmount).gt(
              new Prisma.Decimal(benchmarkAmount).mul('1.25'),
            );
            return {
              approved: !inflated,
              riskScore: inflated ? 25 : 0,
              flagReasons: inflated
                ? ['Contract amount exceeds the Treasury benchmark by more than 25%.']
                : [],
              checks: [],
            };
          },
        ),
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  beforeEach(() => {
    state.ledgerEntries.length = 0;
    state.contract = null;
    state.signatures.length = 0;
    state.remainingAmount = new Prisma.Decimal('10000');
  });

  afterAll(async () => {
    await app.close();
    delete process.env.APPROVAL_SIGNATURE_SECRET;
  });

  it('serves public summary, budgets, alerts, and project timeline without a session', async () => {
    const summary = await request(app.getHttpServer())
      .get('/api/v1/public/summary')
      .expect(200);
    expect(summary.body.totalBudgetAllocated).toBe('10000');

    const budgets = await request(app.getHttpServer())
      .get('/api/v1/public/budgets')
      .expect(200);
    expect(budgets.body[0].projectName).toBe('Demo road upgrade');

    await request(app.getHttpServer())
      .get('/api/v1/public/alerts')
      .expect(200);
    const timeline = await request(app.getHttpServer())
      .get('/api/v1/public/projects/allocation-1/timeline')
      .expect(200);
    expect(timeline.body.project.id).toBe('allocation-1');
  });

  it('enforces procurement role guards and exposes auditor-only ledger verification', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/procurement/suppliers')
      .expect(401);

    await request(app.getHttpServer())
      .get('/api/v1/procurement/suppliers')
      .set('x-demo-role', 'CITIZEN')
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/audit/ledger/verify')
      .set('x-demo-role', 'SUPPLIER')
      .expect(403);

    const verification = await request(app.getHttpServer())
      .get('/api/v1/audit/ledger/verify')
      .set('x-demo-role', 'AGSA_AUDITOR')
      .expect(200);
    expect(verification.body).toEqual({ valid: true });
  });

  it('blocks inflated tenders, then permits a signed and cleared award', async () => {
    const blocked = await request(app.getHttpServer())
      .post('/api/v1/procurement/tenders/draft')
      .set('x-demo-role', 'SUPPLIER')
      .send({
        budgetAllocationId: 'allocation-1',
        contractAmount: 126,
        benchmarkAmount: 100,
      })
      .expect(201);
    expect(blocked.body.created).toBe(false);
    expect(state.contract).toBeNull();

    const draft = await request(app.getHttpServer())
      .post('/api/v1/procurement/tenders/draft')
      .set('x-demo-role', 'SUPPLIER')
      .send({
        budgetAllocationId: 'allocation-1',
        contractAmount: 100,
        benchmarkAmount: 100,
      })
      .expect(201);
    expect(draft.body.created).toBe(true);
    expect(draft.body.contract.status).toBe('PENDING_APPROVAL');

    await request(app.getHttpServer())
      .post('/api/v1/procurement/contracts/contract-1/clearance')
      .set('x-demo-role', 'SUPPLIER')
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/procurement/contracts/contract-1/clearance')
      .set('x-demo-role', 'CFO_APPROVER')
      .expect(409);

    await request(app.getHttpServer())
      .post('/api/v1/procurement/contracts/contract-1/sign-off')
      .set('x-demo-role', 'CFO_APPROVER')
      .expect(201);

    const clearance = await request(app.getHttpServer())
      .post('/api/v1/procurement/contracts/contract-1/clearance')
      .set('x-demo-role', 'CFO_APPROVER')
      .expect(201);
    expect(clearance.body).toEqual({ cleared: true, status: 'AWARDED' });

    const verification = await request(app.getHttpServer())
      .get('/api/v1/audit/ledger/verify')
      .set('x-demo-role', 'AGSA_AUDITOR')
      .expect(200);
    expect(verification.body).toEqual({ valid: true });
  });
});
