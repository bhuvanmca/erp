import 'dotenv/config';

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required environment variable ${name}`);
  return v;
}

const env = process.env.NODE_ENV ?? 'development';

export const config = {
  env,
  isProd: env === 'production',
  port: Number(process.env.PORT ?? 4000),
  jwtAccessSecret: required('JWT_ACCESS_SECRET'),
  jwtRefreshSecret: required('JWT_REFRESH_SECRET'),
  accessTokenTtl: '15m',
  refreshTokenTtlDays: 7,
  corsOrigins: (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  uploadDir: process.env.UPLOAD_DIR ?? './uploads',
  // Browsers drop Secure cookies over plain http, so set COOKIE_SECURE=false while testing on http://<pi-ip>.
  cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : env === 'production',
  // Address customers open shared links on, e.g. https://bhuvan.example.ts.net (no trailing slash).
  // Empty = use whatever address the staff member has the ERP open on.
  publicUrl: (process.env.PUBLIC_URL ?? '').trim().replace(/\/+$/, ''),
};

if (config.isProd && (config.jwtAccessSecret.length < 32 || config.jwtRefreshSecret.length < 32)) {
  throw new Error('JWT secrets must be at least 32 characters in production');
}
