import { firstValueFrom, of } from 'rxjs';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedUser } from '../../auth/roles.decorator';
import { PopiaMaskInterceptor } from './popia-mask.interceptor';

describe('PopiaMaskInterceptor', () => {
  const interceptor = new PopiaMaskInterceptor();
  const sensitiveResponse = {
    director: {
      saIdNumber: '8503201234088X',
      bankAccountHash: 'bank-hash',
    },
    suppliers: [
      {
        saIdNumber: '9001011234088X',
        submissionIp: '192.0.2.5',
      },
    ],
  };

  function executionContext(role: AuthenticatedUser['role']) {
    return {
      switchToHttp: () => ({
        getRequest: () => ({ user: { role } }),
      }),
    } as unknown as ExecutionContext;
  }

  it('masks IDs and strips bank/IP fields for non-auditors', async () => {
    const next = {
      handle: () => of(sensitiveResponse),
    } as CallHandler;

    await expect(
      firstValueFrom(
        interceptor.intercept(executionContext('SUPPLIER'), next),
      ),
    ).resolves.toEqual({
      director: { saIdNumber: '850320****88X' },
      suppliers: [{ saIdNumber: '900101****88X' }],
    });
  });

  it('preserves forensic values for AGSA auditors', async () => {
    const next = {
      handle: () => of(sensitiveResponse),
    } as CallHandler;

    await expect(
      firstValueFrom(
        interceptor.intercept(executionContext('AGSA_AUDITOR'), next),
      ),
    ).resolves.toEqual(sensitiveResponse);
  });
});
