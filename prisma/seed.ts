import '../src/config/load-env';
import { PrismaClient } from '@prisma/client';
import { seedDemoData } from '../src/seeding/demo-seed';

const prisma = new PrismaClient();

prisma
  .$transaction((transaction) => seedDemoData(transaction))
  .catch((error: unknown) => {
    console.error('Failed to seed OpenLedger ZA demo data:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
