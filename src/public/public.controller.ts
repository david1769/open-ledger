import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser, type AuthenticatedUser, type UserRole } from '../auth/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';

@Controller('public')
export class PublicController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('summary')
  async getSummary(@CurrentUser() user?: AuthenticatedUser) {
    return this.prisma.executeWithRetry(async () => {
      const where = getBudgetScope(user);
      const scopedAllocationIds = await this.prisma.budgetAllocation.findMany({
        where,
        select: { id: true },
      });
      const allocationIds = new Set(
        scopedAllocationIds.map((allocation) => allocation.id),
      );
      const [allocations, activeProjects, blockedAttempts] =
        await Promise.all([
          this.prisma.budgetAllocation.aggregate({
            where,
            _sum: { allocatedAmount: true, remainingAmount: true },
          }),
          this.prisma.budgetAllocation.count({
            where: { ...where, remainingAmount: { gt: 0 } },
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
        if (
          typeof payload.budgetAllocationId !== 'string' ||
          !allocationIds.has(payload.budgetAllocationId) ||
          (typeof amount !== 'string' && typeof amount !== 'number')
        ) {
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
    });
  }

  @Public()
  @Get('budgets')
  getBudgets(
    @CurrentUser() user?: AuthenticatedUser,
    @Query('municipality') municipality?: string,
    @Query('ward') ward?: string,
  ) {
    return this.prisma.executeWithRetry(() =>
      this.prisma.budgetAllocation.findMany({
        where: {
          ...getBudgetScope(user),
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
      }),
    );
  }

  @Public()
  @Get('alerts')
  getBlockedAlerts(@CurrentUser() user?: AuthenticatedUser) {
    return this.prisma.executeWithRetry(async () => {
      const budgetScope = getBudgetScope(user);
      const scopedAllocations = await this.prisma.budgetAllocation.findMany({
        where: budgetScope,
        select: { id: true, projectName: true },
      });
      const scopedAllocationIds = new Set(
        scopedAllocations.map((allocation) => allocation.id),
      );
      const entries = await this.prisma.auditLedgerEntry.findMany({
        where: {
          action: {
            in: [
              'TENDER_AWARD_BLOCKED',
              'TENDER_AWARD_REJECTED_INSUFFICIENT_BUDGET',
            ],
          },
        },
        orderBy: [{ timestamp: 'desc' }, { id: 'desc' }],
        take: 100,
        select: {
          id: true,
          timestamp: true,
          action: true,
          payloadJson: true,
        },
      });

      const projectNames = new Map(
        scopedAllocations.map((allocation) => [
          allocation.id,
          allocation.projectName,
        ]),
      );

      return entries
        .filter((entry) => {
          const payload = entry.payloadJson;
          return (
            payload !== null &&
            typeof payload === 'object' &&
            !Array.isArray(payload) &&
            typeof payload.budgetAllocationId === 'string' &&
            scopedAllocationIds.has(payload.budgetAllocationId)
          );
        })
        .slice(0, 10)
        .map((entry) => {
          const payload = entry.payloadJson;
          const details =
            payload !== null &&
            typeof payload === 'object' &&
            !Array.isArray(payload)
              ? payload
              : {};

          return {
            id: entry.id,
            occurredAt: entry.timestamp,
            action: entry.action,
            projectName:
              typeof details.budgetAllocationId === 'string'
                ? (projectNames.get(details.budgetAllocationId) ??
                  'Public funding allocation')
                : 'Public funding allocation',
            contractAmount:
              typeof details.contractAmount === 'string' ||
              typeof details.contractAmount === 'number'
                ? String(details.contractAmount)
                : null,
            flagReasons: Array.isArray(details.flagReasons)
              ? details.flagReasons.filter(
                  (reason): reason is string => typeof reason === 'string',
                )
              : [],
          };
        });
    });
  }

  @Public()
  @Get('projects/:id/timeline')
  async getProjectTimeline(
    @Param('id') id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const allocation = await this.prisma.executeWithRetry(() =>
      this.prisma.budgetAllocation.findFirst({
        where: { id, ...getBudgetScope(user) },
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
            where: { status: 'AWARDED' },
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
      }),
    );

    if (!allocation) {
      throw new NotFoundException(`Budget allocation ${id} was not found.`);
    }

    const auditEntries = await this.prisma.executeWithRetry(() =>
      this.prisma.auditLedgerEntry.findMany({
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
      }),
    );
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

function getBudgetScope(
  user: AuthenticatedUser | undefined,
): Prisma.BudgetAllocationWhereInput {
  if (!user) {
    return {};
  }
  const municipalRoles: UserRole[] = [
    'PROCUREMENT_OFFICER',
    'BID_ADJUDICATION_COMMITTEE',
    'CFO_APPROVER',
  ];
  if (!municipalRoles.includes(user.role)) {
    return {};
  }
  return {
    municipalityCode: user.municipalityCode ?? '__NO_MUNICIPALITY__',
  };
}
