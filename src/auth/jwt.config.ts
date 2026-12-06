export const JWT_ISSUER = 'openledger-za';
export const JWT_AUDIENCE = 'openledger-client';
export const ACCESS_COOKIE_NAME = 'openledger_access';
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

export function getJwtSecret(): string {
  const configuredSecret = process.env.JWT_SECRET?.trim();
  if (configuredSecret) {
    if (configuredSecret.length < 32) {
      throw new Error('JWT_SECRET must be at least 32 characters long.');
    }
    return configuredSecret;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be configured in production.');
  }

  return 'openledger-local-development-only-secret';
}
