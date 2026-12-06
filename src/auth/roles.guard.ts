import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  ROLES_METADATA_KEY,
  type UserRole,
} from './roles.decorator';
import { PUBLIC_ROUTE_METADATA_KEY } from './decorators/public.decorator';

type AuthenticatedRequest = Request & {
  user?: {
    role?: UserRole;
    persalCleared?: boolean;
  };
};

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      PUBLIC_ROUTE_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (!user?.role) {
      throw new UnauthorizedException('Authentication is required.');
    }
    if (user.role !== 'CITIZEN' && user.persalCleared !== true) {
      throw new ForbiddenException(
        'This account is not cleared for government system access.',
      );
    }

    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles?.length) {
      return true;
    }

    if (!requiredRoles.includes(user.role)) {
      throw new ForbiddenException('You do not have permission for this action.');
    }

    return true;
  }
}
