import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { badRequest, parseId } from '../../lib/http';
import { audit } from '../../lib/audit';
import { ALL_PERMISSION_KEYS, PERMISSIONS } from '../../lib/permissions';
import { requirePermission } from '../../middleware/auth';

const router = Router();

router.get('/catalog', requirePermission('roles:write', 'users:read'), (_req, res) => {
  res.json(PERMISSIONS);
});

router.get('/', requirePermission('roles:write', 'users:read', 'users:write'), async (_req, res) => {
  const roles = await prisma.role.findMany({ include: { permissions: true, _count: { select: { users: true } } }, orderBy: { id: 'asc' } });
  res.json(
    roles.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      userCount: r._count.users,
      permissions: r.permissions.map((p) => p.permission),
    })),
  );
});

const roleBody = z.object({
  name: z.string().trim().min(2),
  description: z.string().trim().optional().nullable(),
  permissions: z.array(z.string()).refine((ps) => ps.every((p) => ALL_PERMISSION_KEYS.includes(p)), 'Unknown permission'),
});

router.post('/', requirePermission('roles:write'), async (req, res) => {
  const { permissions, ...data } = roleBody.parse(req.body);
  const role = await prisma.role.create({ data: { ...data, permissions: { create: permissions.map((permission) => ({ permission })) } } });
  audit(req.user!.id, 'CREATE', 'Role', role.id, { name: role.name, permissions });
  res.status(201).json(role);
});

router.put('/:id', requirePermission('roles:write'), async (req, res) => {
  const id = parseId(req.params.id);
  const { permissions, ...data } = roleBody.parse(req.body);
  const role = await prisma.role.findUniqueOrThrow({ where: { id }, include: { permissions: true } });
  if (role.permissions.some((p) => p.permission === '*')) throw badRequest('The Admin role always has full access and cannot be edited');
  // Users pick up the new permissions on their next token refresh (within 15 minutes).
  const updated = await prisma.$transaction(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { roleId: id } });
    return tx.role.update({
      where: { id },
      data: { ...data, permissions: { create: permissions.map((permission) => ({ permission })) } },
    });
  });
  audit(req.user!.id, 'UPDATE', 'Role', id, { name: updated.name, permissions });
  res.json(updated);
});

router.delete('/:id', requirePermission('roles:write'), async (req, res) => {
  const id = parseId(req.params.id);
  const role = await prisma.role.findUniqueOrThrow({ where: { id }, include: { _count: { select: { users: true } } } });
  if (role.isSystem) throw badRequest('Built-in roles cannot be deleted');
  if (role._count.users) throw badRequest('Move the users in this role to another role first');
  await prisma.role.delete({ where: { id } });
  audit(req.user!.id, 'DELETE', 'Role', id, { name: role.name });
  res.json({ ok: true });
});

export default router;
