import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  ROLES_METADATA_KEY,
  USER_ROLES,
  type UserRole,
} from './roles.decorator';

type AuthenticatedRequest = Request & {
  user?: {
    roles?: unknown;
    role?: unknown;
  };
};

function normalizeRoles(value: unknown): UserRole[] {
  const candidates =
    typeof value === 'string'
      ? value.split(',').map((role) => role.trim())
      : Array.isArray(value)
        ? value
        : [];

  return candidates.filter(
    (role): role is UserRole =>
      typeof role === 'string' &&
      USER_ROLES.includes(role as UserRole),
  );
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    let userRoles = normalizeRoles(request.user?.roles);
    if (userRoles.length === 0) {
      userRoles = normalizeRoles(request.user?.role);
    }

    if (
      userRoles.length === 0 &&
      process.env.NODE_ENV !== 'production' &&
      process.env.DEMO_AUTH_ENABLED !== 'false'
    ) {
      userRoles = this.readDemoRoles(request);
    }

    if (userRoles.length === 0) {
      throw new UnauthorizedException('A valid user role is required.');
    }

    return requiredRoles.some((role) => userRoles.includes(role));
  }

  private readDemoRoles(request: AuthenticatedRequest): UserRole[] {
    const headerRoles = request.headers['x-user-roles'];
    const directRoles = normalizeRoles(headerRoles);
    if (directRoles.length > 0) {
      return directRoles;
    }

    const claimsHeader = request.headers['x-mock-jwt-claims'];
    if (typeof claimsHeader !== 'string') {
      return [];
    }

    try {
      const claims: unknown = JSON.parse(claimsHeader);
      if (claims === null || typeof claims !== 'object') {
        return [];
      }

      const record = claims as Record<string, unknown>;
      return normalizeRoles(record.roles ?? record.role);
    } catch {
      return [];
    }
  }
}
