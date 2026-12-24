import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuditLedgerService } from '../audit-ledger/audit-ledger.service';
import { CurrentUser, Roles, type AuthenticatedUser } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { maskPopiaResponse } from '../common/interceptors/popia-mask.interceptor';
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

  /**
   * Export the audit ledger as CSV or JSON.
   * Accessible to any authenticated role; non-AGSA responses are POPIA-masked.
   * Usage: GET /api/v1/audit/export?format=csv  or  ?format=json
   */
  @Get('export')
  @Roles(
    'AGSA_AUDITOR',
    'CITIZEN',
    'SUPPLIER',
    'PROCUREMENT_OFFICER',
    'BID_ADJUDICATION_COMMITTEE',
    'CFO_APPROVER',
  )
  async exportLedger(
    @Query('format') format: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ): Promise<void> {
    const normalizedFormat = (format ?? 'json').toLowerCase();
    if (normalizedFormat !== 'csv' && normalizedFormat !== 'json') {
      throw new BadRequestException(
        'format must be "csv" or "json".',
      );
    }

    const rawEntries = await this.prisma.executeWithRetry(() =>
      this.prisma.auditLedgerEntry.findMany({
        orderBy: [{ timestamp: 'asc' }, { id: 'asc' }],
      }),
    );

    const entries = maskPopiaResponse(rawEntries, user.role) as typeof rawEntries;

    if (normalizedFormat === 'json') {
      const body = JSON.stringify(entries, null, 2);
      res.setHeader('Content-Type', 'application/json');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="audit-ledger.json"',
      );
      res.end(body);
      return;
    }

    // CSV
    const CSV_COLUMNS = [
      'id',
      'timestamp',
      'actor',
      'action',
      'previousHash',
      'currentHash',
    ] as const;

    function escapeCsv(value: unknown): string {
      const str = value === null || value === undefined ? '' : String(value);
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    }

    const header = CSV_COLUMNS.join(',');
    const rows = entries.map((entry) =>
      CSV_COLUMNS.map((col) => escapeCsv(entry[col])).join(','),
    );
    const csv = [header, ...rows].join('\r\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="audit-ledger.csv"',
    );
    res.end(csv);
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
