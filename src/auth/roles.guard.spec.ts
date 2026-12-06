import {
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import {
  PUBLIC_ROUTE_METADATA_KEY,
  ROLES_METADATA_KEY,
} from './roles.decorator';
import type { ExecutionContext } from '@nestjs/common';

describe('RolesGuard', () => {
  const reflectorMock = {
    getAllAndOverride: jest.fn(),
  };
  const guard = new RolesGuard(reflectorMock as unknown as Reflector);
  const handler = () => undefined;
  const controller = class {};

  function contextFor(user?: { role?: string; persalCleared?: boolean }) {
    return {
      getHandler: () => handler,
      getClass: () => controller,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    reflectorMock.getAllAndOverride.mockImplementation((key: string) => {
      if (key === PUBLIC_ROUTE_METADATA_KEY) {
        return false;
      }
      if (key === ROLES_METADATA_KEY) {
        return ['AGSA_AUDITOR'];
      }
      return undefined;
    });
  });

  it('blocks an authenticated user without an allowed role', () => {
    expect(() =>
      guard.canActivate(
        contextFor({ role: 'CITIZEN', persalCleared: true }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('blocks a government user who is not PERSAL-cleared', () => {
    expect(() =>
      guard.canActivate(
        contextFor({
          role: 'PROCUREMENT_OFFICER',
          persalCleared: false,
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('rejects requests without an authenticated role', () => {
    expect(() => guard.canActivate(contextFor())).toThrow(
      UnauthorizedException,
    );
  });

  it('allows an authorized, PERSAL-cleared auditor', () => {
    expect(
      guard.canActivate(
        contextFor({ role: 'AGSA_AUDITOR', persalCleared: true }),
      ),
    ).toBe(true);
  });
});
