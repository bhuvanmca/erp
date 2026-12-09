import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, newTotpSecret, totpAt, verifyTotp } from '../src/lib/totp';
import { backupFileName, backupPath } from '../src/modules/admin/system';
import { requireAuth, signAccessToken, signImpersonationToken, type AuthUser } from '../src/middleware/auth';
import { errorHandler } from '../src/middleware/error';

describe('two-step codes (RFC 6238)', () => {
  const secret = Buffer.from('12345678901234567890');
  it('matches the RFC test vectors', () => {
    const vectors: [number, string][] = [
      [59, '94287082'],
      [1111111109, '07081804'],
      [1111111111, '14050471'],
      [1234567890, '89005924'],
      [2000000000, '69279037'],
    ];
    for (const [t, code] of vectors) expect(totpAt(secret, Math.floor(t / 30), 8)).toBe(code);
  });

  it('round-trips base32 and accepts the current code with one step of drift', () => {
    expect(base32Decode(base32Encode(secret)).equals(secret)).toBe(true);
    const s = newTotpSecret();
    const now = 1_765_000_000_000;
    const step = Math.floor(now / 30000);
    expect(verifyTotp(s, totpAt(base32Decode(s), step), now)).toBe(true);
    expect(verifyTotp(s, totpAt(base32Decode(s), step - 1), now)).toBe(true);
    expect(verifyTotp(s, totpAt(base32Decode(s), step + 3), now)).toBe(false);
    expect(verifyTotp(s, 'abc123', now)).toBe(false);
  });
});

describe('backup files', () => {
  it('names backups in India time', () => {
    expect(backupFileName(new Date('2026-12-09T09:32:00Z'))).toBe('erp-20261209-1502.sql.gz');
  });

  it('only serves backup files from the backup folder', () => {
    expect(backupPath('erp-20261209-1502.sql.gz')).toMatch(/erp-20261209-1502\.sql\.gz$/);
    expect(() => backupPath('../.env')).toThrow();
    expect(() => backupPath('erp-1.sql.gz/../../x')).toThrow();
    expect(() => backupPath('notes.txt')).toThrow();
  });
});

describe('view-as sessions', () => {
  const staff: AuthUser = { id: 7, name: 'Ravi', email: 'ravi@example.com', roleId: 3, roleName: 'Sales', permissions: ['leads:read', 'leads:write'] };
  const app = express();
  app.use(express.json());
  app.use(requireAuth);
  app.get('/thing', (req, res) => res.json({ user: req.user!.id, by: req.user!.impersonatorId ?? null }));
  app.post('/thing', (_req, res) => res.json({ ok: true }));
  app.use(errorHandler);

  it('can read but never change anything', async () => {
    const token = signImpersonationToken(staff, 1);
    const get = await request(app).get('/thing').set('Authorization', `Bearer ${token}`);
    expect(get.status).toBe(200);
    expect(get.body).toEqual({ user: 7, by: 1 });
    const post = await request(app).post('/thing').set('Authorization', `Bearer ${token}`).send({});
    expect(post.status).toBe(403);
    expect(post.body.error).toMatch(/read-only/);
  });

  it('leaves normal sessions able to save', async () => {
    const post = await request(app).post('/thing').set('Authorization', `Bearer ${signAccessToken(staff)}`).send({});
    expect(post.status).toBe(200);
  });
});
