import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';

export { PUBLIC_ROUTE_METADATA_KEY, Public } from './decorators/public.decorator';

export const USER_ROLES = [
  'CITIZEN',
  'SUPPLIER',
  'PROCUREMENT_OFFICER',
  'BID_ADJUDICATION_COMMITTEE',
  'CFO_APPROVER',
  'AGSA_AUDITOR',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export interface AuthenticatedUser {
  id: string;
  sub: string;
  email: string;
  fullName: string;
  role: UserRole;
  municipalityCode: string | null;
  cipcNumber: string | null;
  persalCleared: boolean;
}

export const ROLES_METADATA_KEY = 'open-ledger:roles';

export const Roles = (...roles: UserRole[]) =>
  SetMetadata(ROLES_METADATA_KEY, roles);

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser | undefined =>
    context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>()
      .user,
);
