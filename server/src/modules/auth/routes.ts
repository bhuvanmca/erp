import { Router, type Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../../config';
import { prisma } from '../../lib/prisma';
import { HttpError } from '../../lib/http';
import { audit } from '../../lib/audit';
import { requireAuth, signAccessToken, type AuthUser } from '../../middleware/auth';

const router = Router();
const REFRESH_COOKIE = 'erp_rt';

interface LoadedUser {
  auth: AuthUser;
  tokenVersion: number;
  active: boolean;
}

async function loadUser(userId: number): Promise<LoadedUser | null> {
  const u = await prisma.user.findUnique({ where: { id: userId }, include: { role: { include: { permissions: true } } } });
  if (!u) return null;
  return {
    auth: {
      id: u.id,
      name: u.name,
      email: u.email,
      roleId: u.roleId,
      roleName: u.role.name,
      permissions: u.role.permissions.map((p) => p.permission),
    },
    tokenVersion: u.tokenVersion,
    active: u.active,
  };
}

/** Sets the httpOnly refresh cookie and returns a short-lived access token. */
function issueTokens(res: Response, { auth, tokenVersion }: LoadedUser) {
  const refresh = jwt.sign({ id: auth.id, v: tokenVersion }, config.jwtRefreshSecret, { expiresIn: `${config.refreshTokenTtlDays}d` });
  res.cookie(REFRESH_COOKIE, refresh, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'strict',
    path: '/api/auth',
    maxAge: config.refreshTokenTtlDays * 24 * 3600 * 1000,
  });
  return { accessToken: signAccessToken(auth), user: auth };
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts, try again later' },
});

router.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
  const row = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!row || !(await bcrypt.compare(password, row.passwordHash))) throw new HttpError(401, 'Incorrect email or password');
  if (!row.active) throw new HttpError(403, 'This account is disabled');
  await prisma.user.update({ where: { id: row.id }, data: { lastLoginAt: new Date() } });
  audit(row.id, 'LOGIN', 'User', row.id);
  res.json(issueTokens(res, (await loadUser(row.id))!));
});

router.post('/refresh', async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token) throw new HttpError(401, 'Not signed in');
  let payload: { id: number; v: number };
  try {
    payload = jwt.verify(token, config.jwtRefreshSecret) as { id: number; v: number };
  } catch {
    throw new HttpError(401, 'Session expired');
  }
  const user = await loadUser(payload.id);
  if (!user || !user.active || user.tokenVersion !== payload.v) throw new HttpError(401, 'Session expired');
  res.json(issueTokens(res, user)); // also picks up any role/permission changes
});

router.post('/logout', (_req, res) => {
  res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json(req.user);
});

router.post('/change-password', requireAuth, async (req, res) => {
  const body = z
    .object({ currentPassword: z.string().min(1), newPassword: z.string().min(8, 'Password must be at least 8 characters') })
    .parse(req.body);
  const row = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (!(await bcrypt.compare(body.currentPassword, row.passwordHash))) throw new HttpError(400, 'Current password is incorrect');
  await prisma.user.update({
    where: { id: row.id },
    data: { passwordHash: await bcrypt.hash(body.newPassword, 10), tokenVersion: { increment: 1 } },
  });
  audit(row.id, 'CHANGE_PASSWORD', 'User', row.id);
  // Bumping tokenVersion signs out other devices; this one gets fresh tokens.
  res.json(issueTokens(res, (await loadUser(row.id))!));
});

export default router;
