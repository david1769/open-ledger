import '../src/config/load-env';
import { PrismaClient } from '@prisma/client';
import { seedDemoData } from '../src/seeding/demo-seed';

const databaseUrl =
  process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL or DATABASE_URL_UNPOOLED must be configured.');
}

const prisma = new PrismaClient({
  datasources: { db: { url: databaseUrl } },
});

prisma
  .$transaction((transaction) => seedDemoData(transaction), { timeout: 30_000 })
  .catch((error: unknown) => {
    console.error('Failed to seed OpenLedger ZA demo data:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
