import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditLedgerService } from '../audit-ledger/audit-ledger.service';
import type { AuthenticatedUser, UserRole } from '../auth/roles.decorator';
import { FraudDetectionService } from '../fraud-detection/fraud-detection.service';
import { PrismaService } from '../prisma/prisma.service';

const HIGH_VALUE_THRESHOLD = new Prisma.Decimal('1000000');
const MULTI_PARTY_APPROVAL_ROLES: UserRole[] = [
  'PROCUREMENT_OFFICER',
  'BID_ADJUDICATION_COMMITTEE',
  'CFO_APPROVER',
];

export interface TenderDraftInput {
  budgetAllocationId: string;
  contractAmount: string | number;
  benchmarkAmount: string | number;
  unitRate?: string | number | null;
  docUrl?: string | null;
}

function toPositiveDecimal(value: string | number, field: string): Prisma.Decimal {
  let amount: Prisma.Decimal;
  try {
    amount = new Prisma.Decimal(value);
  } catch {
    throw new BadRequestException(`${field} must be a valid amount.`);
  }
  if (!amount.isFinite() || !amount.gt(0)) {
    throw new BadRequestException(`${field} must be greater than zero.`);
  }
  return amount;
}

function getRequiredApprovalRoles(amount: Prisma.Decimal): UserRole[] {
  return amount.gt(HIGH_VALUE_THRESHOLD)
    ? MULTI_PARTY_APPROVAL_ROLES
    : ['CFO_APPROVER'];
}

function getApprovalSigningSecret(): string {
  const configuredSecret = process.env.APPROVAL_SIGNATURE_SECRET?.trim();
  if (configuredSecret) {
    if (configuredSecret.length < 32) {
      throw new Error(
        'APPROVAL_SIGNATURE_SECRET must be at least 32 characters long.',
      );
    }
    return configuredSecret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'APPROVAL_SIGNATURE_SECRET must be configured in production.',
    );
  }
  return 'openledger-local-approval-signing-secret';
}

function calculateSignatureHash(
  contract: {
    id: string;
    createdByUserId: string | null;
    contractAmount: Prisma.Decimal;
    benchmarkAmount: Prisma.Decimal;
  },
  signerUserId: string,
  signerRole: UserRole,
  signedAt: Date,
): string {
  const signedValue = JSON.stringify([
    contract.id,
    contract.createdByUserId,
    contract.contractAmount.toFixed(2),
    contract.benchmarkAmount.toFixed(2),
    signerUserId,
    signerRole,
    signedAt.toISOString(),
  ]);
  return createHmac('sha256', getApprovalSigningSecret())
    .update(signedValue, 'utf8')
    .digest('hex');
}

function isValidSignature(
  contract: {
    id: string;
    createdByUserId: string | null;
    contractAmount: Prisma.Decimal;
    benchmarkAmount: Prisma.Decimal;
  },
  signature: {
    signerUserId: string;
    signerRole: UserRole;
    signatureHash: string;
    signedAt: Date;
  },
): boolean {
  const expected = Buffer.from(
    calculateSignatureHash(
      contract,
      signature.signerUserId,
      signature.signerRole,
      signature.signedAt,
    ),
    'hex',
  );
  const actual = Buffer.from(signature.signatureHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

@Injectable()
export class ProcurementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fraudDetection: FraudDetectionService,
    private readonly auditLedger: AuditLedgerService,
  ) {
    if (process.env.NODE_ENV === 'production') {
      getApprovalSigningSecret();
    }
  }

  async evaluateDraft(
    user: AuthenticatedUser,
    input: TenderDraftInput,
  ) {
    const { allocation, supplier, evaluation, contractAmount } =
      await this.getDraftEvaluation(user, input);
    this.addBudgetCheck(evaluation, contractAmount.lte(allocation.remainingAmount));
    return { ...evaluation, supplier: { id: supplier.id, companyName: supplier.companyName } };
  }

  async createDraft(
    user: AuthenticatedUser,
    input: TenderDraftInput,
  ) {
    const { allocation, supplier, evaluation, contractAmount, benchmarkAmount } =
      await this.getDraftEvaluation(user, input);
    this.addBudgetCheck(evaluation, contractAmount.lte(allocation.remainingAmount));

    const auditPayload = {
      budgetAllocationId: input.budgetAllocationId,
      supplierId: supplier.id,
      contractAmount: contractAmount.toString(),
      benchmarkAmount: benchmarkAmount.toString(),
      riskScore: evaluation.riskScore,
      flagReasons: evaluation.flagReasons,
    } satisfies Prisma.InputJsonObject;

    if (!evaluation.approved) {
      await this.auditLedger.logAction(
        user.id,
        'TENDER_AWARD_BLOCKED',
        auditPayload,
      );
      return { created: false, ...evaluation };
    }

    return this.prisma.$transaction(async (transaction) => {
      const currentAllocation = await transaction.budgetAllocation.findUnique({
        where: { id: input.budgetAllocationId },
        select: { id: true, remainingAmount: true },
      });
      if (!currentAllocation) {
        throw new NotFoundException('Budget allocation was not found.');
      }

      if (contractAmount.gt(currentAllocation.remainingAmount)) {
        this.addBudgetCheck(evaluation, false);
        await this.auditLedger.appendAction(
          transaction,
          user.id,
          'TENDER_AWARD_REJECTED_INSUFFICIENT_BUDGET',
          {
            ...auditPayload,
            flagReasons: evaluation.flagReasons,
          },
        );
        return { created: false, ...evaluation };
      }

      const contract = await transaction.tenderContract.create({
        data: {
          budgetAllocationId: currentAllocation.id,
          winningSupplierId: supplier.id,
          contractAmount,
          benchmarkAmount,
          unitRate: input.unitRate != null
            ? new Prisma.Decimal(input.unitRate)
            : undefined,
          docUrl: input.docUrl ?? undefined,
          status: 'PENDING_APPROVAL',
          riskScore: evaluation.riskScore,
          flagReasons: evaluation.flagReasons,
          createdByUserId: user.id,
        },
        select: {
          id: true,
          status: true,
          contractAmount: true,
          createdAt: true,
        },
      });
      await this.auditLedger.appendAction(
        transaction,
        user.id,
        'TENDER_DRAFT_SUBMITTED',
        { ...auditPayload, contractId: contract.id },
      );
      return { created: true, ...evaluation, contract };
    });
  }

  async listContracts(user: AuthenticatedUser) {
    const where: Prisma.TenderContractWhereInput =
      user.role === 'AGSA_AUDITOR'
        ? {}
        : user.role === 'SUPPLIER'
          ? { createdByUserId: user.id }
          : {
              budgetAllocation: {
                municipalityCode: user.municipalityCode ?? '__NO_MUNICIPALITY__',
              },
            };

    const contracts = await this.prisma.executeWithRetry(() =>
      this.prisma.tenderContract.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          contractAmount: true,
          benchmarkAmount: true,
          unitRate: true,
          docUrl: true,
          status: true,
          riskScore: true,
          flagReasons: true,
          createdAt: true,
          createdByUserId: true,
          createdByUser: { select: { fullName: true, role: true } },
          budgetAllocation: {
            select: {
              id: true,
              projectName: true,
              municipality: true,
              municipalityCode: true,
              ward: true,
              remainingAmount: true,
            },
          },
          winningSupplier: {
            select: { id: true, companyName: true, cipcNumber: true },
          },
          approvalSignatures: {
            orderBy: { signedAt: 'asc' },
            select: {
              id: true,
              signerUserId: true,
              signerRole: true,
              signatureHash: true,
              signedAt: true,
              signer: { select: { fullName: true } },
            },
          },
        },
      }),
    );
    if (user.role === 'AGSA_AUDITOR') {
      return contracts;
    }
    return contracts.map((contract) => ({
      ...contract,
      approvalSignatures: contract.approvalSignatures.map(
        ({ signatureHash: _signatureHash, ...signature }) => signature,
      ),
    }));
  }

  async listSuppliers(user: AuthenticatedUser) {
    let where: Prisma.SupplierWhereInput = {};
    if (user.role !== 'AGSA_AUDITOR') {
      const linkedSuppliers = await this.prisma.executeWithRetry(() =>
        this.prisma.user.findMany({
          where: {
            role: 'SUPPLIER',
            municipalityCode:
              user.municipalityCode ?? '__NO_MUNICIPALITY__',
            isActive: true,
            cipcNumber: { not: null },
          },
          select: { cipcNumber: true },
        }),
      );
      where = {
        cipcNumber: {
          in: linkedSuppliers.flatMap((supplier) =>
            supplier.cipcNumber ? [supplier.cipcNumber] : [],
          ),
        },
      };
    }
    return this.prisma.executeWithRetry(() =>
      this.prisma.supplier.findMany({
        where,
        select: {
          id: true,
          companyName: true,
          cipcNumber: true,
          taxCompliant: true,
          isBlacklisted: true,
        },
        orderBy: { companyName: 'asc' },
      }),
    );
  }

  async signOff(user: AuthenticatedUser, contractId: string) {
    if (!MULTI_PARTY_APPROVAL_ROLES.includes(user.role)) {
      throw new ForbiddenException('This role cannot sign procurement approvals.');
    }

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const contract = await transaction.tenderContract.findUnique({
          where: { id: contractId },
          select: {
            id: true,
            status: true,
            createdByUserId: true,
            contractAmount: true,
            benchmarkAmount: true,
            budgetAllocation: { select: { municipalityCode: true } },
          },
        });
        if (!contract) {
          throw new NotFoundException('Tender contract was not found.');
        }
        this.assertMunicipalityAccess(user, contract.budgetAllocation.municipalityCode);
        this.assertCanApprove(user, contract);

        const signedAt = new Date();
        const signatureHash = calculateSignatureHash(
          contract,
          user.id,
          user.role,
          signedAt,
        );
        const signature = await transaction.approvalSignature.create({
          data: {
            tenderContractId: contract.id,
            signerUserId: user.id,
            signerRole: user.role,
            signatureHash,
            signedAt,
          },
          select: {
            id: true,
            signerUserId: true,
            signerRole: true,
            signedAt: true,
          },
        });
        await this.auditLedger.appendAction(
          transaction,
          user.id,
          'TENDER_APPROVAL_SIGNED',
          {
            contractId: contract.id,
            signerRole: user.role,
            signatureId: signature.id,
          },
        );
        return signature;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'This role has already signed off on this tender.',
        );
      }
      throw error;
    }
  }

  async clearForAward(user: AuthenticatedUser, contractId: string) {
    if (user.role !== 'CFO_APPROVER') {
      throw new ForbiddenException('Only a CFO Approver can clear an award.');
    }

    return this.prisma.$transaction(async (transaction) => {
      const contract = await transaction.tenderContract.findUnique({
        where: { id: contractId },
        select: {
          id: true,
          status: true,
          createdByUserId: true,
          budgetAllocationId: true,
          contractAmount: true,
          benchmarkAmount: true,
          riskScore: true,
          flagReasons: true,
          budgetAllocation: {
            select: { municipalityCode: true, remainingAmount: true },
          },
          approvalSignatures: {
            select: {
              signerUserId: true,
              signerRole: true,
              signatureHash: true,
              signedAt: true,
            },
          },
        },
      });
      if (!contract) {
        throw new NotFoundException('Tender contract was not found.');
      }
      this.assertMunicipalityAccess(user, contract.budgetAllocation.municipalityCode);
      this.assertCanApprove(user, contract);

      const requiredRoles = getRequiredApprovalRoles(contract.contractAmount);
      const validSignatures = contract.approvalSignatures.filter((signature) =>
        isValidSignature(contract, signature),
      );
      const signedRoles = new Set(validSignatures.map((item) => item.signerRole));
      const signedUsers = new Set(
        validSignatures.map((item) => item.signerUserId),
      );
      if (
        requiredRoles.some((role) => !signedRoles.has(role)) ||
        signedUsers.size !== validSignatures.length ||
        !validSignatures.some(
          (signature) =>
            signature.signerUserId === user.id &&
            signature.signerRole === 'CFO_APPROVER',
        )
      ) {
        throw new ConflictException(
          `Valid sign-offs from ${requiredRoles.join(', ')} are required before clearance.`,
        );
      }

      const claimed = await transaction.tenderContract.updateMany({
        where: { id: contract.id, status: 'PENDING_APPROVAL' },
        data: { status: 'CLEARING' },
      });
      if (claimed.count !== 1) {
        throw new ConflictException('This tender is no longer awaiting clearance.');
      }

      const deducted = await transaction.budgetAllocation.updateMany({
        where: {
          id: contract.budgetAllocationId,
          remainingAmount: { gte: contract.contractAmount },
        },
        data: { remainingAmount: { decrement: contract.contractAmount } },
      });
      if (deducted.count !== 1) {
        await transaction.tenderContract.update({
          where: { id: contract.id },
          data: { status: 'BLOCKED' },
        });
        await this.auditLedger.appendAction(
          transaction,
          user.id,
          'TENDER_AWARD_REJECTED_INSUFFICIENT_BUDGET',
          {
            contractId: contract.id,
            budgetAllocationId: contract.budgetAllocationId,
            contractAmount: contract.contractAmount.toString(),
          },
        );
        return { cleared: false, status: 'BLOCKED' };
      }

      await transaction.tenderContract.update({
        where: { id: contract.id },
        data: { status: 'AWARDED' },
      });
      await this.auditLedger.appendAction(
        transaction,
        user.id,
        'TENDER_AWARD_APPROVED',
        {
          contractId: contract.id,
          budgetAllocationId: contract.budgetAllocationId,
          contractAmount: contract.contractAmount.toString(),
          riskScore: contract.riskScore,
          flagReasons: contract.flagReasons,
        },
      );
      return { cleared: true, status: 'AWARDED' };
    });
  }

  private async getDraftEvaluation(
    user: AuthenticatedUser,
    input: TenderDraftInput,
  ) {
    const contractAmount = toPositiveDecimal(input.contractAmount, 'contractAmount');
    const benchmarkAmount = toPositiveDecimal(
      input.benchmarkAmount,
      'benchmarkAmount',
    );
    if (!user.cipcNumber) {
      throw new ForbiddenException(
        'The supplier account is not linked to a CIPC registration.',
      );
    }

    const [allocation, supplier] = await Promise.all([
      this.prisma.executeWithRetry(() =>
        this.prisma.budgetAllocation.findUnique({
          where: { id: input.budgetAllocationId },
          select: {
            id: true,
            remainingAmount: true,
            municipalityCode: true,
          },
        }),
      ),
      this.prisma.executeWithRetry(() =>
        this.prisma.supplier.findUnique({
          where: { cipcNumber: user.cipcNumber as string },
          select: { id: true, companyName: true },
        }),
      ),
    ]);
    if (!allocation) {
      throw new NotFoundException('Budget allocation was not found.');
    }
    if (!supplier) {
      throw new NotFoundException('The linked supplier registration was not found.');
    }

    const evaluation = await this.fraudDetection.evaluateTenderAward({
      supplierId: supplier.id,
      contractAmount,
      benchmarkAmount,
    });
    return { allocation, supplier, evaluation, contractAmount, benchmarkAmount };
  }

  private addBudgetCheck(
    evaluation: Awaited<
      ReturnType<FraudDetectionService['evaluateTenderAward']>
    >,
    hasEnoughFunds: boolean,
  ): void {
    const reason = 'Budget allocation has insufficient remaining funds.';
    evaluation.checks.push({
      key: 'budget',
      label: 'Available budget check',
      passed: hasEnoughFunds,
      details: hasEnoughFunds
        ? 'Allocation has enough remaining funds for this tender.'
        : 'Contract amount exceeds the allocation’s remaining balance.',
    });
    if (!hasEnoughFunds) {
      evaluation.approved = false;
      evaluation.flagReasons.push(reason);
    }
  }

  private assertCanApprove(
    user: AuthenticatedUser,
    contract: { createdByUserId: string | null; status: string },
  ): void {
    if (contract.createdByUserId === user.id) {
      throw new ForbiddenException(
        'The tender creator cannot approve, sign, or clear their own tender.',
      );
    }
    if (contract.status !== 'PENDING_APPROVAL') {
      throw new ConflictException('This tender is not awaiting approval.');
    }
  }

  private assertMunicipalityAccess(
    user: AuthenticatedUser,
    municipalityCode: string | null,
  ): void {
    if (user.role === 'AGSA_AUDITOR') {
      return;
    }
    if (
      user.role === 'SUPPLIER' ||
      !user.municipalityCode ||
      municipalityCode !== user.municipalityCode
    ) {
      throw new ForbiddenException(
        'This tender is outside your municipal authorization scope.',
      );
    }
  }
}
