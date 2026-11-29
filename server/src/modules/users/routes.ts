import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { badRequest, parseId } from '../../lib/http';
import { audit } from '../../lib/audit';
import { requirePermission } from '../../middleware/auth';

const router = Router();

const publicSelect = {
  id: true, name: true, email: true, phone: true, active: true, lastLoginAt: true, createdAt: true, roleId: true,
  role: { select: { id: true, name: true } },
} as const;

/** Lightweight list for "assign to" dropdowns; available to every signed-in user. */
router.get('/options', async (_req, res) => {
  const users = await prisma.user.findMany({
    where: { active: true },
    select: { id: true, name: true, role: { select: { name: true } } },
    orderBy: { name: 'asc' },
  });
  res.json(users.map((u) => ({ id: u.id, name: u.name, roleName: u.role.name })));
});

router.get('/', requirePermission('users:read', 'users:write'), async (_req, res) => {
  res.json(await prisma.user.findMany({ select: publicSelect, orderBy: { name: 'asc' } }));
});

const userBody = z.object({
  name: z.string().trim().min(2),
  email: z.string().trim().toLowerCase().email(),
  phone: z.string().trim().optional().nullable(),
  roleId: z.number().int(),
  active: z.boolean().default(true),
});

router.post('/', requirePermission('users:write'), async (req, res) => {
  const body = userBody.extend({ password: z.string().min(8, 'Password must be at least 8 characters') }).parse(req.body);
  const { password, ...data } = body;
  const user = await prisma.user.create({ data: { ...data, passwordHash: await bcrypt.hash(password, 10) }, select: publicSelect });
  audit(req.user!.id, 'CREATE', 'User', user.id, { email: user.email, roleId: user.roleId });
  res.status(201).json(user);
});

router.put('/:id', requirePermission('users:write'), async (req, res) => {
  const id = parseId(req.params.id);
  const body = userBody.partial().parse(req.body);
  if (id === req.user!.id && (body.active === false || (body.roleId && body.roleId !== req.user!.roleId))) {
    throw badRequest('You cannot disable your own account or change your own role');
  }
  const before = await prisma.user.findUniqueOrThrow({ where: { id } });
  const revoke = (body.active === false && before.active) || (body.roleId != null && body.roleId !== before.roleId);
  const user = await prisma.user.update({
    where: { id },
    data: { ...body, ...(revoke ? { tokenVersion: { increment: 1 } } : {}) },
    select: publicSelect,
  });
  audit(req.user!.id, 'UPDATE', 'User', id, body);
  res.json(user);
});

router.post('/:id/reset-password', requirePermission('users:write'), async (req, res) => {
  const id = parseId(req.params.id);
  const { password } = z.object({ password: z.string().min(8, 'Password must be at least 8 characters') }).parse(req.body);
  await prisma.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(password, 10), tokenVersion: { increment: 1 } } });
  audit(req.user!.id, 'RESET_PASSWORD', 'User', id);
  res.json({ ok: true });
});

export default router;
