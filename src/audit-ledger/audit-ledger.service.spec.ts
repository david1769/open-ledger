import { createHash } from 'node:crypto';
import { AuditLedgerService } from './audit-ledger.service';
import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

type TestEntry = {
  id: string;
  timestamp: Date;
  actor: string;
  action: string;
  payloadJson: Prisma.InputJsonValue;
  previousHash: string;
  currentHash: string;
};

function canonicalize(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(
      ([a], [b]) => a.localeCompare(b),
    );
    return `{${entries
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalize(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function expectedHash(entry: Omit<TestEntry, 'id' | 'currentHash'>): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        entry.previousHash,
        entry.actor,
        entry.action,
        canonicalize(entry.payloadJson),
        entry.timestamp.toISOString(),
      ]),
      'utf8',
    )
    .digest('hex');
}

describe('AuditLedgerService', () => {
  const entries: TestEntry[] = [];
  const transactionMock = {
    $queryRaw: jest.fn().mockResolvedValue([{ lock_acquired: true }]),
    auditLedgerEntry: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
  };
  const prismaMock = {
    executeWithRetry: jest.fn(
      (operation: () => Promise<unknown>) => operation(),
    ),
    auditLedgerEntry: {
      findMany: jest.fn(),
    },
  };
  const service = new AuditLedgerService(
    prismaMock as unknown as PrismaService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    entries.length = 0;
    transactionMock.auditLedgerEntry.findFirst.mockImplementation(async () =>
      entries.length > 0 ? entries[entries.length - 1] : null,
    );
    transactionMock.auditLedgerEntry.create.mockImplementation(
      async ({ data }: { data: Omit<TestEntry, 'id'> }) => {
        const entry = { ...data, id: `entry-${entries.length + 1}` };
        entries.push(entry as TestEntry);
        return entry;
      },
    );
    prismaMock.auditLedgerEntry.findMany.mockImplementation(async () => entries);
  });

  it('chains sequential entries and verifies their SHA-256 hashes', async () => {
    await service.appendAction(
      transactionMock as unknown as Prisma.TransactionClient,
      'actor-1',
      'ACTION_ONE',
      { amount: 10 },
    );
    await service.appendAction(
      transactionMock as unknown as Prisma.TransactionClient,
      'actor-2',
      'ACTION_TWO',
      { amount: 20 },
    );

    expect(entries[0].previousHash).toBe('0'.repeat(64));
    expect(entries[0].currentHash).toBe(expectedHash(entries[0]));
    expect(entries[1].previousHash).toBe(entries[0].currentHash);
    expect(entries[1].currentHash).toBe(expectedHash(entries[1]));
    await expect(service.verifyChainIntegrity()).resolves.toBe(true);
  });

  it('detects a payload changed after the entry was hashed', async () => {
    await service.appendAction(
      transactionMock as unknown as Prisma.TransactionClient,
      'actor-1',
      'AWARD',
      { amount: 100 },
    );
    (entries[0].payloadJson as { amount: number }).amount = 999;

    await expect(service.verifyChainIntegrity()).resolves.toBe(false);
  });
});
