import {
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import {
  USER_ROLES,
  type AuthenticatedUser,
  type UserRole,
} from './roles.decorator';
import { PUBLIC_ROUTE_METADATA_KEY } from './decorators/public.decorator';

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

const DEMO_USERS_BY_ROLE: Record<UserRole, string> = {
  CITIZEN: 'citizen.demo@openledger.local',
  SUPPLIER: 'supplier.demo@openledger.local',
  PROCUREMENT_OFFICER: 'procurement.demo@openledger.local',
  BID_ADJUDICATION_COMMITTEE: 'committee.demo@openledger.local',
  CFO_APPROVER: 'cfo.demo@openledger.local',
  AGSA_AUDITOR: 'auditor.demo@openledger.local',
};

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      PUBLIC_ROUTE_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const demoRoleHeader = request.headers['x-demo-role'];
    if (demoRoleHeader !== undefined) {
      if (
        process.env.DEMO_MODE !== 'true' ||
        process.env.NODE_ENV === 'production'
      ) {
        throw new UnauthorizedException('Demo role authentication is disabled.');
      }

      const demoRole =
        typeof demoRoleHeader === 'string' &&
        USER_ROLES.includes(demoRoleHeader as UserRole)
          ? (demoRoleHeader as UserRole)
          : undefined;
      if (!demoRole) {
        throw new UnauthorizedException('The requested demo role is invalid.');
      }

      const user = await this.prisma.executeWithRetry(() =>
        this.prisma.user.findUnique({
          where: { email: DEMO_USERS_BY_ROLE[demoRole] },
          select: {
            id: true,
            email: true,
            fullName: true,
            role: true,
            municipalityCode: true,
            cipcNumber: true,
            saIdNumber: true,
          },
        }),
      );
      if (!user) {
        throw new UnauthorizedException(
          'No active demo account exists for the requested role.',
        );
      }

      const persalMatch = user.saIdNumber
        ? await this.prisma.executeWithRetry(() =>
            this.prisma.persalEmployee.findUnique({
              where: { saIdNumber: user.saIdNumber as string },
              select: { id: true },
            }),
          )
        : null;
      request.user = {
        id: user.id,
        sub: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        municipalityCode: user.municipalityCode,
        cipcNumber: user.cipcNumber,
        persalCleared: persalMatch === null,
      };
      return true;
    }

    return (await super.canActivate(context)) as boolean;
  }
}
