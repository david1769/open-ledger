import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import {
  ROLES_METADATA_KEY,
  type UserRole,
} from '../auth/roles.decorator';

const SENSITIVE_FIELD_NAMES = new Set([
  'saidnumber',
  'bankaccounthash',
]);

function stripSensitiveFields(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripSensitiveFields);
  }

  if (value === null || typeof value !== 'object' || value instanceof Date) {
    return value;
  }

  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    return value;
  }

  const result: Record<string, unknown> = {};
  for (const [key, nestedValue] of Object.entries(value)) {
    const normalizedKey = key.replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (SENSITIVE_FIELD_NAMES.has(normalizedKey)) {
      continue;
    }
    result[key] = stripSensitiveFields(nestedValue);
  }
  return result;
}

@Injectable()
export class PopiaDataMaskingInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    const roles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!roles?.includes('CITIZEN')) {
      return next.handle();
    }

    return next.handle().pipe(map(stripSensitiveFields));
  }
}
