import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { AuditLedgerService } from '../audit-ledger/audit-ledger.service';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { FraudDetectionService } from '../fraud-detection/fraud-detection.service';
import { PrismaService } from '../prisma/prisma.service';

type AuthenticatedRequest = Request & {
  user?: {
    id?: string;
    sub?: string;
    roles?: string[];
    role?: string;
  };
};

interface AwardTenderRequest {
  budgetAllocationId: string;
  supplierId: string;
  contractAmount: string | number;
  benchmarkAmount: string | number;
}

function parseAwardRequest(body: unknown): AwardTenderRequest {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException('A JSON request body is required.');
  }

  const input = body as Record<string, unknown>;
  const budgetAllocationId = input.budgetAllocationId;
  const supplierId = input.supplierId;
  if (
    typeof budgetAllocationId !== 'string' ||
    budgetAllocationId.trim().length === 0
  ) {
    throw new BadRequestException(
      'budgetAllocationId must be a non-empty string.',
    );
  }
  if (typeof supplierId !== 'string' || supplierId.trim().length === 0) {
    throw new BadRequestException('supplierId must be a non-empty string.');
  }

  const isAmount = (value: unknown): value is string | number =>
    (typeof value === 'string' && value.trim().length > 0) ||
    (typeof value === 'number' && Number.isFinite(value));

  if (!isAmount(input.contractAmount)) {
    throw new BadRequestException('contractAmount must be a valid amount.');
  }
  if (!isAmount(input.benchmarkAmount)) {
    throw new BadRequestException('benchmarkAmount must be a valid amount.');
  }

  return {
    budgetAllocationId,
    supplierId,
    contractAmount: input.contractAmount,
    benchmarkAmount: input.benchmarkAmount,
  };
}

function getActor(request: AuthenticatedRequest): string {
  const user = request.user;
  return user?.id ?? user?.sub ?? 'SUPPLY_CHAIN_OFFICIAL';
}

@Controller('procurement')
@UseGuards(RolesGuard)
export class ProcurementController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fraudDetection: FraudDetectionService,
    private readonly auditLedger: AuditLedgerService,
  ) {}

  @Get('suppliers')
  @Roles('SUPPLY_CHAIN_OFFICIAL')
  listSuppliers() {
    return this.prisma.supplier.findMany({
      select: {
        id: true,
        companyName: true,
        cipcNumber: true,
        taxCompliant: true,
        isBlacklisted: true,
      },
      orderBy: { companyName: 'asc' },
    });
  }

  @Post('tenders/award')
  @Roles('SUPPLY_CHAIN_OFFICIAL')
  async awardTender(
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const input = parseAwardRequest(body);
    const evaluation = await this.fraudDetection.evaluateTenderAward({
      supplierId: input.supplierId,
      contractAmount: input.contractAmount,
      benchmarkAmount: input.benchmarkAmount,
    });
    const contractAmount = new Prisma.Decimal(input.contractAmount);
    const actor = getActor(request);
    const auditPayload = {
      budgetAllocationId: input.budgetAllocationId,
      supplierId: input.supplierId,
      contractAmount: contractAmount.toString(),
      benchmarkAmount: new Prisma.Decimal(input.benchmarkAmount).toString(),
      riskScore: evaluation.riskScore,
      flagReasons: evaluation.flagReasons,
    } satisfies Prisma.InputJsonObject;

    if (!evaluation.approved) {
      await this.auditLedger.logAction(
        actor,
        'TENDER_AWARD_BLOCKED',
        auditPayload,
      );
      return { awarded: false, ...evaluation };
    }

    return this.prisma.$transaction(async (transaction) => {
      const allocation = await transaction.budgetAllocation.findUnique({
        where: { id: input.budgetAllocationId },
        select: { id: true },
      });
      if (!allocation) {
        throw new NotFoundException(
          `Budget allocation ${input.budgetAllocationId} was not found.`,
        );
      }

      const deducted = await transaction.budgetAllocation.updateMany({
        where: {
          id: input.budgetAllocationId,
          remainingAmount: { gte: contractAmount },
        },
        data: { remainingAmount: { decrement: contractAmount } },
      });

      if (deducted.count === 0) {
        const insufficientBudgetReason =
          'Budget allocation has insufficient remaining funds.';
        await this.auditLedger.appendAction(
          transaction,
          actor,
          'TENDER_AWARD_REJECTED_INSUFFICIENT_BUDGET',
          {
            ...auditPayload,
            flagReasons: [
              ...evaluation.flagReasons,
              insufficientBudgetReason,
            ],
          },
        );
        return {
          awarded: false,
          ...evaluation,
          flagReasons: [...evaluation.flagReasons, insufficientBudgetReason],
        };
      }

      const contract = await transaction.tenderContract.create({
        data: {
          budgetAllocationId: input.budgetAllocationId,
          winningSupplierId: input.supplierId,
          contractAmount,
          benchmarkAmount: new Prisma.Decimal(input.benchmarkAmount),
          status: 'AWARDED',
          riskScore: evaluation.riskScore,
          flagReasons: evaluation.flagReasons,
        },
      });

      await this.auditLedger.appendAction(
        transaction,
        actor,
        'TENDER_AWARD_APPROVED',
        { ...auditPayload, contractId: contract.id },
      );

      return { awarded: true, ...evaluation, contract };
    });
  }
}
