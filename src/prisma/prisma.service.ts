import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

const DATABASE_UNAVAILABLE_MESSAGE =
  'Database is currently waking up from idle suspension or unavailable. Please try again in a few seconds.';
const QUERY_RETRY_DELAYS_MS = [1000, 2000, 4000, 8000];

function isTransientConnectionError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const errorRecord = error as Record<string, unknown>;
  const errorCode = errorRecord.code ?? errorRecord.errorCode;
  if (errorCode === 'P1001' || errorCode === 'P1008') {
    return true;
  }

  const message =
    typeof errorRecord.message === 'string'
      ? errorRecord.message.toLowerCase()
      : '';

  return (
    message.includes("can't reach database server") ||
    message.includes('connection timeout') ||
    message.includes('connection timed out') ||
    message.includes('timed out') ||
    message.includes('timeout')
  );
}

function getRuntimeDatabaseUrl(): string | undefined {
  const databaseUrl =
    process.env.DIRECT_URL ??
    process.env.DATABASE_URL_UNPOOLED ??
    process.env.DATABASE_URL;
  if (!databaseUrl) {
    return undefined;
  }

  const parsedUrl = new URL(databaseUrl);
  if (
    !process.env.DIRECT_URL &&
    !process.env.DATABASE_URL_UNPOOLED &&
    parsedUrl.hostname.includes('-pooler')
  ) {
    parsedUrl.searchParams.set('pgbouncer', 'true');
  }

  return parsedUrl.toString();
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    const databaseUrl = getRuntimeDatabaseUrl();

    super(
      {
        ...(databaseUrl
          ? { datasources: { db: { url: databaseUrl } } }
          : {}),
        transactionOptions: {
          maxWait: 10_000,
          timeout: 30_000,
        },
      },
    );
  }

  async onModuleInit(): Promise<void> {
    const retryDelaysMs = [1000, 2000, 4000, 8000, 16000];

    for (let attempt = 0; ; attempt += 1) {
      try {
        await this.$connect();
        return;
      } catch (error) {
        const isDatabaseUnavailable =
          typeof error === 'object' &&
          error !== null &&
          'errorCode' in error &&
          error.errorCode === 'P1001';

        if (!isDatabaseUnavailable || attempt >= retryDelaysMs.length) {
          throw error;
        }

        const delayMs = retryDelaysMs[attempt];
        console.warn(
          `Prisma could not reach the database (P1001); retrying in ${delayMs}ms.`,
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  async executeWithRetry<T>(operation: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await operation();
      } catch (error) {
        if (!isTransientConnectionError(error)) {
          throw error;
        }

        if (attempt >= QUERY_RETRY_DELAYS_MS.length) {
          throw new ServiceUnavailableException(
            DATABASE_UNAVAILABLE_MESSAGE,
          );
        }

        const delayMs = QUERY_RETRY_DELAYS_MS[attempt];
        await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
