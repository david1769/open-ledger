import { ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from './prisma.service';

describe('PrismaService connection retry', () => {
  const service = new PrismaService();

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('retries P1001 and returns the successful query result', async () => {
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const operation = jest
      .fn<Promise<string>, []>()
      .mockRejectedValueOnce({ code: 'P1001' })
      .mockResolvedValueOnce('connected');

    const result = service.executeWithRetry(operation);
    await jest.runAllTimersAsync();

    await expect(result).resolves.toBe('connected');
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('maps exhausted P1001 retries to HTTP 503', async () => {
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const operation = jest.fn<Promise<never>, []>().mockRejectedValue({
      code: 'P1001',
    });

    const result = service.executeWithRetry(operation);
    const rejection = expect(result).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await jest.runAllTimersAsync();
    await rejection;

    expect(operation).toHaveBeenCalledTimes(5);
    await expect(result).rejects.toMatchObject({ status: 503 });
  });
});
