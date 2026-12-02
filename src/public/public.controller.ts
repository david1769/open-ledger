import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { PrismaService } from '../prisma/prisma.service';

@Controller('public')
@UseGuards(RolesGuard)
@Roles('CITIZEN')
export class PublicController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('summary')
  async getSummary() {
    const [allocations, activeProjects, blockedAttempts] =
      await Promise.all([
        this.prisma.budgetAllocation.aggregate({
          _sum: { allocatedAmount: true, remainingAmount: true },
        }),
        this.prisma.budgetAllocation.count({
          where: { remainingAmount: { gt: 0 } },
        }),
        this.prisma.auditLedgerEntry.findMany({
          where: { action: 'TENDER_AWARD_BLOCKED' },
          select: { payloadJson: true },
        }),
      ]);

    const totalRandsSaved = blockedAttempts.reduce((total, entry) => {
      const payload = entry.payloadJson;
      if (
        payload === null ||
        typeof payload !== 'object' ||
        Array.isArray(payload)
      ) {
        return total;
      }

      const amount = payload.contractAmount;
      if (typeof amount !== 'string' && typeof amount !== 'number') {
        return total;
      }

      return total.add(new Prisma.Decimal(amount));
    }, new Prisma.Decimal(0));
    const totalAllocated =
      allocations._sum.allocatedAmount ?? new Prisma.Decimal(0);
    const totalRemaining =
      allocations._sum.remainingAmount ?? new Prisma.Decimal(0);

    return {
      totalBudgetAllocated: totalAllocated,
      totalDisbursed: totalAllocated.minus(totalRemaining),
      totalRandsSaved,
      activeProjectCount: activeProjects,
    };
  }

  @Get('budgets')
  getBudgets(
    @Query('municipality') municipality?: string,
    @Query('ward') ward?: string,
  ) {
    return this.prisma.budgetAllocation.findMany({
      where: {
        ...(municipality ? { municipality: { equals: municipality } } : {}),
        ...(ward ? { ward: { equals: ward } } : {}),
      },
      select: {
        id: true,
        department: true,
        municipality: true,
        ward: true,
        projectName: true,
        allocatedAmount: true,
        remainingAmount: true,
        fiscalYear: true,
      },
      orderBy: [{ fiscalYear: 'desc' }, { projectName: 'asc' }],
    });
  }

  @Get('projects/:id/timeline')
  async getProjectTimeline(@Param('id') id: string) {
    const allocation = await this.prisma.budgetAllocation.findUnique({
      where: { id },
      select: {
        id: true,
        department: true,
        municipality: true,
        ward: true,
        projectName: true,
        allocatedAmount: true,
        remainingAmount: true,
        fiscalYear: true,
        tenderContracts: {
          select: {
            id: true,
            contractAmount: true,
            benchmarkAmount: true,
            status: true,
            riskScore: true,
            flagReasons: true,
            createdAt: true,
            winningSupplier: { select: { companyName: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!allocation) {
      throw new NotFoundException(`Budget allocation ${id} was not found.`);
    }

    const auditEntries = await this.prisma.auditLedgerEntry.findMany({
      where: {
        action: {
          in: [
            'TENDER_AWARD_BLOCKED',
            'TENDER_AWARD_REJECTED_INSUFFICIENT_BUDGET',
          ],
        },
      },
      orderBy: [{ timestamp: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        timestamp: true,
        actor: true,
        action: true,
        payloadJson: true,
      },
    });
    const blockedAttempts = auditEntries
      .filter((entry) => {
        const payload = entry.payloadJson;
        return (
          payload !== null &&
          typeof payload === 'object' &&
          !Array.isArray(payload) &&
          payload.budgetAllocationId === id
        );
      })
      .map((entry) => ({
        id: entry.id,
        occurredAt: entry.timestamp,
        actor: entry.actor,
        action: entry.action,
        details: entry.payloadJson,
      }));

    return {
      project: {
        ...allocation,
        status:
          allocation.remainingAmount.gt(0) ? 'ACTIVE' : 'FULLY_ALLOCATED',
      },
      lifecycle: allocation.tenderContracts.map((contract) => ({
        occurredAt: contract.createdAt,
        event: 'TENDER_CONTRACT',
        contract,
      })),
      blockedAttempts,
    };
  }
}
