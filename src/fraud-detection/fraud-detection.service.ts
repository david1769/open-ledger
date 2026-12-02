import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const RISK_POINTS = {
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

    const supplier = await this.prisma.supplier.findUnique({
      where: { id: input.supplierId },
      select: {
        id: true,
        isBlacklisted: true,
        taxCompliant: true,
        bankAccountHash: true,
        submissionIp: true,
        directors: {
          select: { saIdNumber: true },
        },
      },
    });

    if (!supplier) {
      throw new NotFoundException(
        `Supplier ${input.supplierId} was not found.`,
      );
    }

    const flagReasons: string[] = [];
    let riskScore = 0;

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
    if (directorIdNumbers.length > 0) {
      const matchingEmployees = await this.prisma.persalEmployee.findMany({
        where: { saIdNumber: { in: directorIdNumbers } },
        select: { id: true },
      });

      if (matchingEmployees.length > 0) {
        flagReasons.push(
          'A supplier director is listed as a PERSAL employee.',
        );
        riskScore += RISK_POINTS.conflictOfInterest;
      }
    }

    if (contractAmount.gt(benchmarkAmount.mul('1.25'))) {
      flagReasons.push(
        'Contract amount exceeds the Treasury benchmark by more than 25%.',
      );
      riskScore += RISK_POINTS.priceInflation;
    }

    const bankAccountHash = supplier.bankAccountHash.trim();
    const submissionIp = supplier.submissionIp.trim();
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
      const otherSuppliers = await this.prisma.supplier.findMany({
        where: {
          id: { not: supplier.id },
          OR: collusionConditions,
        },
        select: {
          bankAccountHash: true,
          submissionIp: true,
        },
      });

      const sharesBankAccount = otherSuppliers.some(
        (other) =>
          bankAccountHash.length > 0 &&
          other.bankAccountHash === bankAccountHash,
      );
      const sharesSubmissionIp = otherSuppliers.some(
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

    riskScore = Math.min(riskScore, 100);

    return {
      approved:
        !supplier.isBlacklisted && riskScore < APPROVAL_THRESHOLD,
      riskScore,
      flagReasons,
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
