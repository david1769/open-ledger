import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import type { AuthenticatedUser } from '../../auth/roles.decorator';

const RESTRICTED_FIELD_NAMES = new Set([
  'bankaccounthash',
  'submissionip',
]);

export function maskPopiaResponse(
  value: unknown,
  role: AuthenticatedUser['role'] | undefined,
): unknown {
  return role === 'AGSA_AUDITOR' ? value : sanitizeResponse(value);
}

function maskSaIdNumber(value: unknown): unknown {
  if (typeof value !== 'string' || value.length === 0) {
    return value;
  }
  if (value.length <= 6) {
    return '*'.repeat(value.length);
  }
  return `${value.slice(0, 6)}****${value.slice(-3)}`;
}

function sanitizeResponse(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitizeResponse);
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
    if (RESTRICTED_FIELD_NAMES.has(normalizedKey)) {
      continue;
    }
    result[key] =
      normalizedKey === 'saidnumber'
        ? maskSaIdNumber(nestedValue)
        : sanitizeResponse(nestedValue);
  }
  return result;
}

@Injectable()
export class PopiaMaskInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();
    return next.handle().pipe(
      map((value) => maskPopiaResponse(value, request.user?.role)),
    );
  }
}
