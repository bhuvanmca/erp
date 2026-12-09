import { Router, type Request } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { badRequest, forbidden, parseId } from '../../lib/http';
import { audit } from '../../lib/audit';
import { can, requirePermission } from '../../middleware/auth';
import { isSuperPermissionSet } from '../../lib/permissions';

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

/** Whether a role makes its users super admins. */
async function isSuperRole(roleId: number) {
  const perms = await prisma.rolePermission.findMany({ where: { roleId }, select: { permission: true } });
  return isSuperPermissionSet(perms.map((p) => p.permission));
}

/** Only a super admin may create, change or reset the password of a super admin. */
async function guardSuper(req: Request, roleIds: (number | undefined)[]) {
  if (can(req, 'system:admin')) return;
  for (const roleId of roleIds) if (roleId != null && (await isSuperRole(roleId))) throw forbidden('Only a super admin can manage super admin accounts');
}

/** Refuses a change that would leave no active super admin. */
async function guardLastSuper(userId: number, next: { roleId?: number; active?: boolean }, before: { roleId: number; active: boolean }) {
  if (!before.active || !(await isSuperRole(before.roleId))) return;
  const staysSuper = (next.active ?? true) && (next.roleId == null || next.roleId === before.roleId || (await isSuperRole(next.roleId)));
  if (staysSuper) return;
  const superRoles = (await prisma.rolePermission.findMany({ where: { permission: { in: ['*', 'system:admin'] } }, select: { roleId: true } })).map((r) => r.roleId);
  const others = await prisma.user.count({ where: { id: { not: userId }, active: true, roleId: { in: superRoles } } });
  if (others === 0) throw badRequest('This is the last active super admin; make someone else a super admin first');
}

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
  await guardSuper(req, [data.roleId]);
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
  await guardSuper(req, [before.roleId, body.roleId]);
  await guardLastSuper(id, body, before);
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
  await guardSuper(req, [(await prisma.user.findUniqueOrThrow({ where: { id }, select: { roleId: true } })).roleId]);
  await prisma.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(password, 10), tokenVersion: { increment: 1 } } });
  audit(req.user!.id, 'RESET_PASSWORD', 'User', id);
  res.json({ ok: true });
});

export default router;
