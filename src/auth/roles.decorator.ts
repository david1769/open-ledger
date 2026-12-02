import { SetMetadata } from '@nestjs/common';

export const USER_ROLES = [
  'CITIZEN',
  'SUPPLY_CHAIN_OFFICIAL',
  'AGSA_AUDITOR',
] as const;

export type UserRole = (typeof USER_ROLES)[number];
export const ROLES_METADATA_KEY = 'open-ledger:roles';

export const Roles = (...roles: UserRole[]) =>
  SetMetadata(ROLES_METADATA_KEY, roles);
