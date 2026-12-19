/**
 * Reads and validates environment variables once, so a missing setting fails fast with a
 * clear message instead of a confusing error deep inside a request.
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. Copy .env.example to .env and fill it in.`);
  return value;
}

export const env = {
  get mongoUri() {
    return required('MONGODB_URI');
  },
  get mongoDb() {
    return process.env.MONGODB_DB || 'ipl_live';
  },
  get jwtSecret() {
    const secret = required('JWT_SECRET');
    if (secret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters long.');
    return secret;
  },
  get jwtExpiresIn() {
    return process.env.JWT_EXPIRES_IN || '7d';
  },
  get port() {
    return Number(process.env.PORT) || 4000;
  },
  get cookieSecure() {
    return process.env.COOKIE_SECURE === 'true';
  },
};
