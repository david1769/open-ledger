import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma, type AuditLedgerEntry } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const GENESIS_HASH = '0'.repeat(64);

function canonicalizeJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalizeJson).join(',')}]`;
  }

  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(
      ([left], [right]) => (left < right ? -1 : left > right ? 1 : 0),
    );
    return `{${entries
      .map(
        ([key, item]) =>
          `${JSON.stringify(key)}:${canonicalizeJson(item)}`,
      )
      .join(',')}}`;
  }

  const serialized = JSON.stringify(value);
  if (serialized === undefined) {
    throw new TypeError('Audit payload must contain only JSON values.');
  }

  return serialized;
}

function computeEntryHash(
  previousHash: string,
  actor: string,
  action: string,
  payloadJson: unknown,
  timestamp: Date,
): string {
  const hashInput = JSON.stringify([
    previousHash,
    actor,
    action,
    canonicalizeJson(payloadJson),
    timestamp.toISOString(),
  ]);

  return createHash('sha256').update(hashInput, 'utf8').digest('hex');
}

@Injectable()
export class AuditLedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async logAction(
    actor: string,
    action: string,
    payloadJson: Prisma.InputJsonValue,
  ): Promise<AuditLedgerEntry> {
    return this.prisma.$transaction((transaction) =>
      this.appendAction(transaction, actor, action, payloadJson),
    );
  }

  async appendAction(
    transaction: Prisma.TransactionClient,
    actor: string,
    action: string,
    payloadJson: Prisma.InputJsonValue,
  ): Promise<AuditLedgerEntry> {
    // Prisma cannot deserialize PostgreSQL's void return type directly.
    await transaction.$queryRaw`
      SELECT pg_advisory_xact_lock(1431053900, 1106244178) IS NOT NULL
        AS lock_acquired
    `;

    const latestEntry = await transaction.auditLedgerEntry.findFirst({
      orderBy: [{ timestamp: 'desc' }, { id: 'desc' }],
      select: { timestamp: true, currentHash: true },
    });
    const previousHash = latestEntry?.currentHash ?? GENESIS_HASH;
    const now = new Date();
    const timestamp =
      latestEntry && latestEntry.timestamp.getTime() >= now.getTime()
        ? new Date(latestEntry.timestamp.getTime() + 1)
        : now;
    const currentHash = computeEntryHash(
      previousHash,
      actor,
      action,
      payloadJson,
      timestamp,
    );

    return transaction.auditLedgerEntry.create({
      data: {
        actor,
        action,
        payloadJson,
        previousHash,
        currentHash,
        timestamp,
      },
    });
  }

  async verifyChainIntegrity(): Promise<boolean> {
    const entries = await this.prisma.executeWithRetry(() =>
      this.prisma.auditLedgerEntry.findMany({
        orderBy: [{ timestamp: 'asc' }, { id: 'asc' }],
      }),
    );

    let expectedPreviousHash = GENESIS_HASH;
    for (const entry of entries) {
      if (entry.previousHash !== expectedPreviousHash) {
        return false;
      }

      const expectedCurrentHash = computeEntryHash(
        entry.previousHash,
        entry.actor,
        entry.action,
        entry.payloadJson,
        entry.timestamp,
      );
      if (entry.currentHash !== expectedCurrentHash) {
        return false;
      }

      expectedPreviousHash = entry.currentHash;
    }

    return true;
  }
}
