import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, Roles, type AuthenticatedUser } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ProcurementService, type TenderDraftInput } from './procurement.service';

function parseDraftRequest(body: unknown): TenderDraftInput {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException('A JSON request body is required.');
  }
  const input = body as Record<string, unknown>;
  if (
    typeof input.budgetAllocationId !== 'string' ||
    input.budgetAllocationId.trim().length === 0
  ) {
    throw new BadRequestException(
      'budgetAllocationId must be a non-empty string.',
    );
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
    budgetAllocationId: input.budgetAllocationId,
    contractAmount: input.contractAmount,
    benchmarkAmount: input.benchmarkAmount,
  };
}

function parseBidRequest(body: unknown): TenderDraftInput {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException('A JSON request body is required.');
  }
  const input = body as Record<string, unknown>;

  if (
    typeof input.budgetId !== 'string' ||
    input.budgetId.trim().length === 0
  ) {
    throw new BadRequestException('budgetId must be a non-empty string.');
  }

  const isAmount = (value: unknown): value is string | number =>
    (typeof value === 'string' && value.trim().length > 0) ||
    (typeof value === 'number' && Number.isFinite(value));

  if (!isAmount(input.amount)) {
    throw new BadRequestException('amount must be a valid amount.');
  }
  if (!isAmount(input.unitRate)) {
    throw new BadRequestException('unitRate must be a valid amount.');
  }

  if (input.docUrl !== undefined && input.docUrl !== null) {
    if (typeof input.docUrl !== 'string') {
      throw new BadRequestException('docUrl must be a string.');
    }
    try {
      const url = new URL(input.docUrl);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        throw new Error('bad protocol');
      }
    } catch {
      throw new BadRequestException('docUrl must be a valid HTTP or HTTPS URL.');
    }
  }

  return {
    budgetAllocationId: input.budgetId,
    contractAmount: input.amount,
    // unitRate serves as the per-unit benchmark for fraud evaluation
    benchmarkAmount: input.unitRate,
    unitRate: input.unitRate,
    docUrl: typeof input.docUrl === 'string' ? input.docUrl : undefined,
  };
}

@Controller('procurement')
@UseGuards(RolesGuard)
export class ProcurementController {
  constructor(private readonly procurement: ProcurementService) {}

  @Get('suppliers')
  @Roles(
    'PROCUREMENT_OFFICER',
    'BID_ADJUDICATION_COMMITTEE',
    'CFO_APPROVER',
    'AGSA_AUDITOR',
  )
  listSuppliers(@CurrentUser() user: AuthenticatedUser) {
    return this.procurement.listSuppliers(user);
  }

  @Post('tenders/evaluate')
  @Roles('SUPPLIER')
  evaluateDraft(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.procurement.evaluateDraft(user, parseDraftRequest(body));
  }

  @Post('tenders/draft')
  @Roles('SUPPLIER')
  createDraft(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.procurement.createDraft(user, parseDraftRequest(body));
  }

  /**
   * POST /api/v1/suppliers/bids
   * Supplier submits a bid directly by budget allocation ID, total amount,
   * unit rate (used as the benchmark for fraud evaluation), and an optional
   * document URL.  Requires SUPPLIER role; feeds the same approval queue.
   */
  @Post('suppliers/bids')
  @Roles('SUPPLIER')
  submitBid(
    @Body() body: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.procurement.createDraft(user, parseBidRequest(body));
  }

  @Get('contracts')
  @Roles(
    'SUPPLIER',
    'PROCUREMENT_OFFICER',
    'BID_ADJUDICATION_COMMITTEE',
    'CFO_APPROVER',
    'AGSA_AUDITOR',
  )
  listContracts(@CurrentUser() user: AuthenticatedUser) {
    return this.procurement.listContracts(user);
  }

  @Post('contracts/:id/sign-off')
  @Roles(
    'PROCUREMENT_OFFICER',
    'BID_ADJUDICATION_COMMITTEE',
    'CFO_APPROVER',
  )
  signOff(
    @Param('id') contractId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.procurement.signOff(user, contractId);
  }

  @Post('contracts/:id/clearance')
  @Roles('CFO_APPROVER')
  clearForAward(
    @Param('id') contractId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.procurement.clearForAward(user, contractId);
  }
}
