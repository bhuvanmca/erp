import { Router, type Request, type Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../../config';
import { prisma } from '../../lib/prisma';
import { HttpError } from '../../lib/http';
import { audit } from '../../lib/audit';
import { requireAuth, signAccessToken, type AuthUser } from '../../middleware/auth';
import { isSuperPermissionSet } from '../../lib/permissions';
import { getSystemState, maintenanceError } from '../../lib/system';
import { newTotpSecret, totpUri, verifyTotp } from '../../lib/totp';

const router = Router();
const REFRESH_COOKIE = 'erp_rt';

interface LoadedUser {
  auth: AuthUser;
  tokenVersion: number;
  active: boolean;
}

export async function loadUser(userId: number): Promise<LoadedUser | null> {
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

const SUPER_PORTAL_ONLY = 'This sign-in is for super admins. Use the main sign-in page.';

/** Records a failed sign-in for the Security page: the email tried, where from, and why. */
function failedLogin(req: Request, email: string, reason: string, userId?: number) {
  audit(userId, 'LOGIN_FAILED', 'User', userId, { email, ip: req.ip, reason });
}

/**
 * Checks the password, then either signs in or, when two-step verification is on, returns a
 * 5-minute ticket to finish with the authenticator code at /login/2fa.
 * `portal: 'superadmin'` is the super admin portal's sign-in: only super admins get through.
 */
router.post('/login', loginLimiter, async (req, res) => {
  const { email, password, portal } = z
    .object({ email: z.string().email(), password: z.string().min(1), portal: z.enum(['erp', 'superadmin']).default('erp') })
    .parse(req.body);
  const row = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!row || !(await bcrypt.compare(password, row.passwordHash))) {
    failedLogin(req, email, row ? 'Wrong password' : 'Unknown email', row?.id);
    throw new HttpError(401, 'Incorrect email or password');
  }
  if (!row.active) {
    failedLogin(req, email, 'Account disabled', row.id);
    throw new HttpError(403, 'This account is disabled');
  }
  const user = (await loadUser(row.id))!;
  const isSuper = isSuperPermissionSet(user.auth.permissions);
  if (portal === 'superadmin' && !isSuper) {
    failedLogin(req, email, 'Not a super admin (super admin sign-in)', row.id);
    throw new HttpError(403, SUPER_PORTAL_ONLY);
  }
  const system = await getSystemState();
  if (system.maintenanceMode && !isSuper) throw maintenanceError(system.maintenanceMessage);

  if (row.totpEnabledAt) {
    const ticket = jwt.sign({ id: row.id, purpose: '2fa', portal }, config.jwtAccessSecret, { expiresIn: '5m' });
    return res.json({ twoFactor: true, ticket });
  }
  res.json(await completeLogin(res, user));
});

async function completeLogin(res: Response, user: LoadedUser) {
  await prisma.user.update({ where: { id: user.auth.id }, data: { lastLoginAt: new Date() } });
  audit(user.auth.id, 'LOGIN', 'User', user.auth.id);
  return issueTokens(res, user);
}

const twoFactorLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts, try again later' },
});

/** Second step of signing in: the 6-digit code from the authenticator app. */
router.post('/login/2fa', twoFactorLimiter, async (req, res) => {
  const { ticket, code } = z.object({ ticket: z.string(), code: z.string() }).parse(req.body);
  let payload: { id: number; purpose: string };
  try {
    payload = jwt.verify(ticket, config.jwtAccessSecret) as { id: number; purpose: string };
  } catch {
    throw new HttpError(401, 'The sign-in took too long; enter your password again');
  }
  if (payload.purpose !== '2fa') throw new HttpError(401, 'Invalid sign-in ticket');
  const row = await prisma.user.findUnique({ where: { id: payload.id } });
  if (!row?.active || !row.totpSecret || !row.totpEnabledAt) throw new HttpError(401, 'Invalid sign-in ticket');
  if (!verifyTotp(row.totpSecret, code)) {
    failedLogin(req, row.email, 'Wrong two-step code', row.id);
    throw new HttpError(401, 'That code is not right; check the time on your phone and try the newest code');
  }
  res.json(await completeLogin(res, (await loadUser(row.id))!));
});

// ── Two-step verification setup for the signed-in user ──

/** Starts setup: a new secret, not yet active, and the link for the authenticator app's QR code. */
router.post('/2fa/setup', requireAuth, async (req, res) => {
  const row = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (row.totpEnabledAt) throw new HttpError(400, 'Two-step verification is already on');
  const secret = newTotpSecret();
  await prisma.user.update({ where: { id: row.id }, data: { totpSecret: secret } });
  const issuer = (await prisma.companySetting.findUnique({ where: { id: 1 }, select: { name: true } }))?.name ?? 'ERP';
  res.json({ secret, uri: totpUri(secret, row.email, `${issuer} ERP`) });
});

/** Finishes setup once the app shows a matching code. */
router.post('/2fa/enable', requireAuth, async (req, res) => {
  const { code } = z.object({ code: z.string() }).parse(req.body);
  const row = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (!row.totpSecret) throw new HttpError(400, 'Start the setup first');
  if (!verifyTotp(row.totpSecret, code)) throw new HttpError(400, 'That code is not right; try the newest code in the app');
  await prisma.user.update({ where: { id: row.id }, data: { totpEnabledAt: new Date() } });
  audit(row.id, 'ENABLE_2FA', 'User', row.id);
  res.json({ ok: true });
});

/** Turns it off; needs the password and a current code. */
router.post('/2fa/disable', requireAuth, async (req, res) => {
  const { password, code } = z.object({ password: z.string().min(1), code: z.string() }).parse(req.body);
  const row = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (!row.totpEnabledAt || !row.totpSecret) throw new HttpError(400, 'Two-step verification is not on');
  if (!(await bcrypt.compare(password, row.passwordHash))) throw new HttpError(400, 'Password is incorrect');
  if (!verifyTotp(row.totpSecret, code)) throw new HttpError(400, 'That code is not right');
  await prisma.user.update({ where: { id: row.id }, data: { totpSecret: null, totpEnabledAt: null } });
  audit(row.id, 'DISABLE_2FA', 'User', row.id);
  res.json({ ok: true });
});

router.get('/2fa', requireAuth, async (req, res) => {
  const row = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: { totpEnabledAt: true } });
  res.json({ enabled: !!row.totpEnabledAt, since: row.totpEnabledAt });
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
