import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const RISK_POINTS = {
  invalidCipcNumber: 40,
  blacklisted: 40,
  taxNonCompliant: 25,
  conflictOfInterest: 40,
  priceInflation: 25,
  collusion: 35,
} as const;

const APPROVAL_THRESHOLD = 50;

export interface TenderAwardEvaluationInput {
  supplierId: string;
  contractAmount: Prisma.Decimal | number | string;
  benchmarkAmount: Prisma.Decimal | number | string;
}

export interface TenderAwardEvaluation {
  approved: boolean;
  riskScore: number;
  flagReasons: string[];
  checks: {
    key: string;
    label: string;
    passed: boolean;
    details: string;
  }[];
}

@Injectable()
export class FraudDetectionService {
  constructor(private readonly prisma: PrismaService) {}

  async evaluateTenderAward(
    input: TenderAwardEvaluationInput,
  ): Promise<TenderAwardEvaluation> {
    const contractAmount = this.toPositiveDecimal(
      input.contractAmount,
      'contractAmount',
    );
    const benchmarkAmount = this.toPositiveDecimal(
      input.benchmarkAmount,
      'benchmarkAmount',
    );

    const supplier = await this.prisma.executeWithRetry(() =>
      this.prisma.supplier.findUnique({
        where: { id: input.supplierId },
        select: {
          id: true,
          cipcNumber: true,
          isBlacklisted: true,
          taxCompliant: true,
          bankAccountHash: true,
          submissionIp: true,
          directors: {
            select: { saIdNumber: true },
          },
        },
      }),
    );

    if (!supplier) {
      throw new NotFoundException(
        `Supplier ${input.supplierId} was not found.`,
      );
    }

    const flagReasons: string[] = [];
    const checks: TenderAwardEvaluation['checks'] = [];
    let riskScore = 0;
    const cipcNumberIsValid =
      /^\d{4}\/\d{6}\/\d{2}$/.test(supplier.cipcNumber);

    checks.push({
      key: 'cipc',
      label: 'CIPC company registration',
      passed: cipcNumberIsValid,
      details: cipcNumberIsValid
        ? 'Registration number format is valid. Live CIPC registry status is not checked in this demo.'
        : 'Registration number format is invalid.',
    });

    if (!cipcNumberIsValid) {
      flagReasons.push('CIPC registration number format is invalid.');
      riskScore += RISK_POINTS.invalidCipcNumber;
    }

    const supplierEligible =
      !supplier.isBlacklisted && supplier.taxCompliant;
    checks.push({
      key: 'eligibility',
      label: 'Supplier tax and blacklist screening',
      passed: supplierEligible,
      details: supplier.isBlacklisted
        ? 'Supplier is blacklisted.'
        : supplier.taxCompliant
          ? 'Supplier is tax-compliant and not blacklisted.'
          : 'Supplier is not tax-compliant.',
    });

    if (supplier.isBlacklisted) {
      flagReasons.push('Supplier is blacklisted.');
      riskScore += RISK_POINTS.blacklisted;
    }

    if (!supplier.taxCompliant) {
      flagReasons.push('Supplier is not tax-compliant.');
      riskScore += RISK_POINTS.taxNonCompliant;
    }

    const directorIdNumbers = supplier.directors.map(
      (director) => director.saIdNumber,
    );
    let hasConflictOfInterest = false;
    if (directorIdNumbers.length > 0) {
      const matchingEmployees = await this.prisma.executeWithRetry(() =>
        this.prisma.persalEmployee.findMany({
          where: { saIdNumber: { in: directorIdNumbers } },
          select: { id: true },
        }),
      );

      if (matchingEmployees.length > 0) {
        hasConflictOfInterest = true;
        flagReasons.push(
          'A supplier director is listed as a PERSAL employee.',
        );
        riskScore += RISK_POINTS.conflictOfInterest;
      }
    }
    checks.push({
      key: 'persal',
      label: 'PERSAL employee conflict check',
      passed: !hasConflictOfInterest,
      details: hasConflictOfInterest
        ? 'At least one supplier director matches a PERSAL employee.'
        : 'No supplier director matched the seeded PERSAL records.',
    });

    const exceedsBenchmark =
      contractAmount.gt(benchmarkAmount.mul('1.25'));
    checks.push({
      key: 'price',
      label: 'Price reasonableness analysis',
      passed: !exceedsBenchmark,
      details: exceedsBenchmark
        ? 'Contract exceeds the Treasury benchmark by more than 25%.'
        : 'Contract is within 25% of the Treasury benchmark.',
    });

    if (exceedsBenchmark) {
      flagReasons.push(
        'Contract amount exceeds the Treasury benchmark by more than 25%.',
      );
      riskScore += RISK_POINTS.priceInflation;
    }

    const bankAccountHash = supplier.bankAccountHash.trim();
    const submissionIp = supplier.submissionIp.trim();
    let sharesBankAccount = false;
    let sharesSubmissionIp = false;
    const collusionConditions: Prisma.SupplierWhereInput[] = [];
    if (bankAccountHash.length > 0) {
      collusionConditions.push({
        bankAccountHash,
      });
    }
    if (submissionIp.length > 0) {
      collusionConditions.push({ submissionIp });
    }

    if (collusionConditions.length > 0) {
      const otherSuppliers = await this.prisma.executeWithRetry(() =>
        this.prisma.supplier.findMany({
          where: {
            id: { not: supplier.id },
            OR: collusionConditions,
          },
          select: {
            bankAccountHash: true,
            submissionIp: true,
          },
        }),
      );

      sharesBankAccount = otherSuppliers.some(
        (other) =>
          bankAccountHash.length > 0 &&
          other.bankAccountHash === bankAccountHash,
      );
      sharesSubmissionIp = otherSuppliers.some(
        (other) =>
          submissionIp.length > 0 && other.submissionIp === submissionIp,
      );

      if (sharesBankAccount || sharesSubmissionIp) {
        const sharedSignals = [
          sharesBankAccount ? 'bank-account hash' : undefined,
          sharesSubmissionIp ? 'submission IP' : undefined,
        ].filter((signal): signal is string => signal !== undefined);
        flagReasons.push(
          `Supplier shares ${sharedSignals.join(' and ')} with another registered supplier.`,
        );
        riskScore += RISK_POINTS.collusion;
      }
    }
    checks.push({
      key: 'collusion',
      label: 'Collusion detection',
      passed: !sharesBankAccount && !sharesSubmissionIp,
      details:
        sharesBankAccount || sharesSubmissionIp
          ? `Shared ${[
              sharesBankAccount ? 'bank-account hash' : undefined,
              sharesSubmissionIp ? 'submission IP' : undefined,
            ]
              .filter((signal): signal is string => signal !== undefined)
              .join(' and ')} with another registered supplier.`
          : 'No shared bank-account hash or submission IP was found.',
    });

    riskScore = Math.min(riskScore, 100);

    return {
      approved:
        cipcNumberIsValid &&
        !supplier.isBlacklisted &&
        supplier.taxCompliant &&
        !hasConflictOfInterest &&
        !exceedsBenchmark &&
        !sharesBankAccount &&
        !sharesSubmissionIp &&
        riskScore < APPROVAL_THRESHOLD,
      riskScore,
      flagReasons,
      checks,
    };
  }

  private toPositiveDecimal(
    value: Prisma.Decimal | number | string,
    fieldName: string,
  ): Prisma.Decimal {
    let amount: Prisma.Decimal;
    try {
      amount = new Prisma.Decimal(value);
    } catch {
      throw new BadRequestException(`${fieldName} must be a valid amount.`);
    }

    if (!amount.isFinite() || !amount.gt(0)) {
      throw new BadRequestException(`${fieldName} must be greater than zero.`);
    }

    return amount;
  }
}
