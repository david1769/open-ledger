import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuditLedgerService } from '../audit-ledger/audit-ledger.service';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { seedDemoData } from '../seeding/demo-seed';

function ensureDemoEndpointEnabled(): void {
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.DEMO_MODE !== 'true'
  ) {
    throw new ForbiddenException(
      'Demo-only audit operations are disabled.',
    );
  }
}

@Controller('audit')
@UseGuards(RolesGuard)
@Roles('AGSA_AUDITOR')
export class AuditController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLedger: AuditLedgerService,
  ) {}

  @Get('ledger')
  getLedger() {
    return this.prisma.executeWithRetry(() =>
      this.prisma.auditLedgerEntry.findMany({
        orderBy: [{ timestamp: 'asc' }, { id: 'asc' }],
      }),
    );
  }

  @Get('ledger/verify')
  async verifyLedger() {
    return { valid: await this.auditLedger.verifyChainIntegrity() };
  }

  @Post('demo/tamper/:id')
  async tamperLedgerEntry(@Param('id') id: string) {
    ensureDemoEndpointEnabled();

    const updated = await this.prisma.$executeRaw`
      UPDATE "AuditLedgerEntry"
      SET "action" = 'TAMPERED: ' || "action"
      WHERE "id" = ${id}
    `;

    if (updated === 0) {
      throw new NotFoundException(`Audit ledger entry ${id} was not found.`);
    }

    return { tampered: true, id };
  }

  @Post('demo/reset')
  async resetDemoData() {
    ensureDemoEndpointEnabled();

    await this.prisma.$transaction(async (transaction) => {
      await transaction.tenderContract.deleteMany();
      await transaction.auditLedgerEntry.deleteMany();
      await seedDemoData(transaction);
    });

    return {
      reset: true,
      message: 'Demo transactions cleared and seed data restored.',
    };
  }
}
