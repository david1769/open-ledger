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
