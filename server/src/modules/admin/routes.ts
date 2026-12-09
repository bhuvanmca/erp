import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import type { LeadStatus, OrderStatus, Prisma, QuoteStatus } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { badRequest, notFound, paging, parseId, str } from '../../lib/http';
import { phoneSearchDigits } from '../../lib/phone';
import { audit } from '../../lib/audit';
import { requirePermission, signImpersonationToken } from '../../middleware/auth';
import { isSuperPermissionSet } from '../../lib/permissions';
import { invalidateSystemState } from '../../lib/system';
import { loadUser } from '../auth/routes';
import { backupFileName, backupPath, health, listBackups, runBackup } from './system';
import { exportWorkbook } from './export';
import { PHOTO_DIR } from '../execution/routes';

/*
 * Super admin portal tools: dashboard and health, system controls (maintenance, announcement),
 * backups and data export, security (failed sign-ins, sign-out, two-step reset, view-as),
 * the activity (audit) log, and fixing records — deleting a
 * lead, quotation, sales order or customer, or setting its status outside the usual workflow.
 * Every fix is written to the audit log with a snapshot of the record as it was.
 */

const router = Router();
router.use(requirePermission('system:admin'));

// ──────────────────────────────── Dashboard ─────────────────────────────────

router.get('/dashboard', async (_req, res) => {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekAgo = new Date(now.getTime() - 7 * 86400000);
  const superRoleIds = (await prisma.rolePermission.findMany({ where: { permission: { in: ['*', 'system:admin'] } }, select: { roleId: true } })).map((r) => r.roleId);
  const [counts, users, signedInToday, superAdmins, superWith2fa, failed, recent, settings, backups, h] = await Promise.all([
    Promise.all([
      prisma.lead.count(),
      prisma.quotation.count(),
      prisma.salesOrder.count(),
      prisma.customer.count(),
      prisma.product.count({ where: { active: true } }),
      prisma.purchaseOrder.count({ where: { status: { in: ['ORDERED', 'PARTIAL'] } } }),
    ]),
    prisma.user.count({ where: { active: true } }),
    prisma.user.count({ where: { active: true, lastLoginAt: { gte: startOfDay } } }),
    prisma.user.count({ where: { active: true, roleId: { in: superRoleIds } } }),
    prisma.user.count({ where: { active: true, roleId: { in: superRoleIds }, totpEnabledAt: { not: null } } }),
    prisma.auditLog.findMany({ where: { action: 'LOGIN_FAILED', createdAt: { gte: weekAgo } }, orderBy: { id: 'desc' }, take: 10 }),
    prisma.auditLog.findMany({ where: { action: { not: 'LOGIN_FAILED' } }, orderBy: { id: 'desc' }, take: 10, include: { user: { select: { name: true } } } }),
    prisma.companySetting.findUnique({ where: { id: 1 }, select: { maintenanceMode: true, maintenanceMessage: true, announcement: true, announcementLevel: true } }),
    listBackups(),
    health(),
  ]);
  const [leads, quotations, orders, customers, products, openPOs] = counts;
  const failedCount = await prisma.auditLog.count({ where: { action: 'LOGIN_FAILED', createdAt: { gte: weekAgo } } });
  res.json({
    counts: { leads, quotations, orders, customers, products, openPOs },
    users: { active: users, signedInToday, superAdmins, superWith2fa },
    failedLogins: { count: failedCount, latest: failed },
    recent,
    system: settings,
    backups: { available: backups.available, count: backups.files.length, latest: backups.files[0] ?? null },
    health: h,
  });
});

router.get('/health', async (_req, res) => {
  res.json(await health());
});

// ───────────────────────────── System controls ──────────────────────────────

const systemBody = z.object({
  maintenanceMode: z.boolean(),
  maintenanceMessage: z.string().trim().max(500).optional().nullable(),
  announcement: z.string().trim().max(500).optional().nullable(),
  announcementLevel: z.enum(['info', 'warning']).optional().nullable(),
});

router.put('/system', async (req, res) => {
  const data = systemBody.parse(req.body);
  const saved = await prisma.companySetting.update({
    where: { id: 1 },
    data: { ...data, maintenanceMessage: data.maintenanceMessage || null, announcement: data.announcement || null },
    select: { maintenanceMode: true, maintenanceMessage: true, announcement: true, announcementLevel: true },
  });
  invalidateSystemState();
  audit(req.user!.id, 'UPDATE', 'System', 1, saved);
  res.json(saved);
});

// ──────────────────────────── Backups and export ────────────────────────────

router.get('/backups', async (_req, res) => {
  res.json(await listBackups());
});

router.post('/backups', async (req, res) => {
  const made = await runBackup();
  audit(req.user!.id, 'BACKUP', 'System', undefined, { file: made.file, bytes: made.bytes });
  res.json(made);
});

router.get('/backups/:file', async (req, res) => {
  const full = backupPath(String(req.params.file));
  audit(req.user!.id, 'DOWNLOAD_BACKUP', 'System', undefined, { file: path.basename(full) });
  res.download(full, path.basename(full));
});

router.get('/export', async (req, res) => {
  const buf = await exportWorkbook();
  audit(req.user!.id, 'EXPORT', 'System', undefined, { bytes: buf.length });
  const date = backupFileName().slice(4, 12);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="erp-export-${date}.xlsx"`);
  res.send(buf);
});

// ───────────────────────── Execution stages and years ───────────────────────

router.get('/execution-stages', async (_req, res) => {
  const stages = await prisma.executionStage.findMany({
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true, active: true, sortOrder: true, _count: { select: { steps: true } } },
  });
  res.json(stages.map(({ _count, ...s }) => ({ ...s, records: _count.steps })));
});

const stageName = z.string().trim().min(2, 'Give the stage a name').max(60);

router.post('/execution-stages', async (req, res) => {
  const { name } = z.object({ name: stageName }).parse(req.body);
  const last = await prisma.executionStage.aggregate({ _max: { sortOrder: true } });
  const stage = await prisma.executionStage.create({ data: { name, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  audit(req.user!.id, 'CREATE', 'ExecutionStage', stage.id, { name });
  res.status(201).json(stage);
});

router.put('/execution-stages/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const data = z.object({ name: stageName.optional(), active: z.boolean().optional() }).parse(req.body);
  const stage = await prisma.executionStage.update({ where: { id }, data });
  audit(req.user!.id, 'UPDATE', 'ExecutionStage', id, data);
  res.json(stage);
});

/** Moves a stage one place up or down the order. */
router.post('/execution-stages/:id/move', async (req, res) => {
  const id = parseId(req.params.id);
  const { direction } = z.object({ direction: z.enum(['up', 'down']) }).parse(req.body);
  const all = await prisma.executionStage.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { id: true } });
  const i = all.findIndex((s) => s.id === id);
  const j = direction === 'up' ? i - 1 : i + 1;
  if (i < 0) throw notFound('Stage');
  if (j >= 0 && j < all.length) {
    [all[i], all[j]] = [all[j], all[i]];
    await prisma.$transaction(all.map((s, n) => prisma.executionStage.update({ where: { id: s.id }, data: { sortOrder: n + 1 } })));
  }
  res.json({ ok: true });
});

/** Deletes a stage nobody has used; a stage with records is hidden instead, keeping its history. */
router.delete('/execution-stages/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const records = await prisma.executionStep.count({ where: { stageId: id } });
  if (records) {
    await prisma.executionStage.update({ where: { id }, data: { active: false } });
    audit(req.user!.id, 'HIDE', 'ExecutionStage', id, { records });
    return res.json({ ok: true, hidden: true, records });
  }
  await prisma.executionStage.delete({ where: { id } });
  audit(req.user!.id, 'DELETE', 'ExecutionStage', id);
  res.json({ ok: true, deleted: true });
});

/** The financial years (start years) offered in the header Year filter; empty means the default list. */
router.put('/financial-years', async (req, res) => {
  const { years } = z.object({ years: z.array(z.number().int().min(2000).max(2100)).max(30) }).parse(req.body);
  const list = [...new Set(years)].sort((a, b) => b - a);
  await prisma.companySetting.update({ where: { id: 1 }, data: { financialYears: list } });
  audit(req.user!.id, 'UPDATE', 'FinancialYears', 1, { years: list });
  res.json({ years: list });
});

// ───────────────────────────────── Security ─────────────────────────────────

/** Users with their sign-in and two-step state, for the portal's Users and Security pages. */
router.get('/users-security', async (_req, res) => {
  const users = await prisma.user.findMany({
    select: { id: true, totpEnabledAt: true, lastLoginAt: true },
  });
  res.json(Object.fromEntries(users.map((u) => [u.id, { twoFactor: !!u.totpEnabledAt, lastLoginAt: u.lastLoginAt }])));
});

router.get('/failed-logins', async (req, res) => {
  const days = Math.min(90, Math.max(1, Number(req.query.days) || 30));
  const since = new Date(Date.now() - days * 86400000);
  res.json(await prisma.auditLog.findMany({ where: { action: 'LOGIN_FAILED', createdAt: { gte: since } }, orderBy: { id: 'desc' }, take: 500 }));
});

/** Signs a user out on every device (their current access token lapses within 15 minutes). */
router.post('/users/:id/sign-out', async (req, res) => {
  const id = parseId(req.params.id);
  await prisma.user.update({ where: { id }, data: { tokenVersion: { increment: 1 } } });
  audit(req.user!.id, 'SIGN_OUT_EVERYWHERE', 'User', id);
  res.json({ ok: true });
});

/** Turns off someone's two-step verification, e.g. after a lost phone. */
router.post('/users/:id/reset-2fa', async (req, res) => {
  const id = parseId(req.params.id);
  await prisma.user.update({ where: { id }, data: { totpSecret: null, totpEnabledAt: null, tokenVersion: { increment: 1 } } });
  audit(req.user!.id, 'RESET_2FA', 'User', id);
  res.json({ ok: true });
});

/** A 30-minute, read-only session as another user, to see what they see. */
router.post('/impersonate/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const target = await loadUser(id);
  if (!target) throw notFound('User');
  if (!target.active) throw badRequest('This account is disabled');
  if (isSuperPermissionSet(target.auth.permissions)) throw badRequest('Super admins cannot be viewed as');
  audit(req.user!.id, 'IMPERSONATE', 'User', id, { name: target.auth.name });
  res.json({ accessToken: signImpersonationToken(target.auth, req.user!.id), user: { ...target.auth, impersonatorId: req.user!.id } });
});

// ─────────────────────────────── Activity log ───────────────────────────────

router.get('/audit', async (req, res) => {
  const { page, pageSize, skip, take } = paging(req.query);
  const where: Prisma.AuditLogWhereInput = {};
  const userId = str(req.query.userId);
  if (userId) where.userId = parseId(userId);
  const entity = str(req.query.entity);
  if (entity) where.entity = entity;
  const action = str(req.query.action);
  if (action) where.action = action;
  const q = str(req.query.q);
  if (q) where.entityId = q;
  const from = str(req.query.from);
  const to = str(req.query.to);
  if (from || to) where.createdAt = { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) };
  const [data, total] = await Promise.all([
    prisma.auditLog.findMany({ where, skip, take, orderBy: { id: 'desc' }, include: { user: { select: { id: true, name: true } } } }),
    prisma.auditLog.count({ where }),
  ]);
  res.json({ data, total, page, pageSize });
});

router.get('/audit/facets', async (_req, res) => {
  const [entities, actions] = await Promise.all([
    prisma.auditLog.findMany({ distinct: ['entity'], select: { entity: true }, orderBy: { entity: 'asc' } }),
    prisma.auditLog.findMany({ distinct: ['action'], select: { action: true }, orderBy: { action: 'asc' } }),
  ]);
  res.json({ entities: entities.map((e) => e.entity), actions: actions.map((a) => a.action) });
});

// ─────────────────────────────── Fix records ────────────────────────────────

const LEAD_STATUSES: LeadStatus[] = ['NEW', 'CONTACTED', 'QUALIFIED', 'QUOTED', 'WON', 'LOST'];
const QUOTE_STATUSES: QuoteStatus[] = ['DRAFT', 'SENT', 'APPROVED', 'REJECTED', 'EXPIRED'];
const ORDER_STATUSES: OrderStatus[] = ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];

/** Search leads, quotations, sales orders and customers by number, name or phone. */
router.get('/records', async (req, res) => {
  const q = str(req.query.q);
  if (!q || q.length < 2) return res.json([]);
  const digits = phoneSearchDigits(q);
  const text = { contains: q, mode: 'insensitive' as const };
  const take = 15;
  const [leads, quotations, orders, customers] = await Promise.all([
    prisma.lead.findMany({
      where: { OR: [{ number: text }, { name: text }, ...(digits ? [{ phone: { contains: digits } }] : [])] },
      take,
      orderBy: { id: 'desc' },
      select: { id: true, number: true, name: true, phone: true, status: true, _count: { select: { quotations: true } } },
    }),
    prisma.quotation.findMany({
      where: { OR: [{ number: text }, { customer: { name: text } }, ...(digits ? [{ customer: { phone: { contains: digits } } }] : [])] },
      take,
      orderBy: { id: 'desc' },
      select: { id: true, number: true, status: true, grandTotal: true, customer: { select: { name: true } }, salesOrder: { select: { number: true } } },
    }),
    prisma.salesOrder.findMany({
      where: { OR: [{ number: text }, { customer: { name: text } }, ...(digits ? [{ customer: { phone: { contains: digits } } }] : [])] },
      take,
      orderBy: { id: 'desc' },
      select: {
        id: true, number: true, status: true, grandTotal: true, customer: { select: { name: true } },
        items: { select: { issuedQty: true } }, _count: { select: { serials: true } },
      },
    }),
    prisma.customer.findMany({
      where: { OR: [{ name: text }, ...(digits ? [{ phone: { contains: digits } }] : [])] },
      take,
      orderBy: { id: 'desc' },
      select: { id: true, name: true, phone: true, _count: { select: { quotations: true, salesOrders: true, leads: true } } },
    }),
  ]);
  res.json([
    ...leads.map((l) => ({
      type: 'lead', id: l.id, number: l.number, title: l.name ?? l.phone, status: l.status, statuses: LEAD_STATUSES,
      blockers: l._count.quotations ? [`${l._count.quotations} quotation(s)`] : [],
    })),
    ...quotations.map((qt) => ({
      type: 'quotation', id: qt.id, number: qt.number, title: qt.customer.name, status: qt.status, amount: qt.grandTotal,
      statuses: qt.salesOrder ? [] : QUOTE_STATUSES,
      blockers: qt.salesOrder ? [`sales order ${qt.salesOrder.number}`] : [],
    })),
    ...orders.map((o) => {
      const issued = o.items.some((i) => Number(i.issuedQty) > 0);
      return {
        type: 'order', id: o.id, number: o.number, title: o.customer.name, status: o.status, amount: o.grandTotal, statuses: ORDER_STATUSES,
        blockers: [...(issued ? ['stock issued'] : []), ...(o._count.serials ? [`${o._count.serials} serial number(s)`] : [])],
      };
    }),
    ...customers.map((c) => ({
      type: 'customer', id: c.id, number: c.phone, title: c.name, status: null, statuses: [],
      blockers: [
        ...(c._count.quotations ? [`${c._count.quotations} quotation(s)`] : []),
        ...(c._count.salesOrders ? [`${c._count.salesOrders} order(s)`] : []),
      ],
    })),
  ]);
});

const TYPES = ['lead', 'quotation', 'order', 'customer'] as const;
type RecordType = (typeof TYPES)[number];
const ENTITY: Record<RecordType, string> = { lead: 'Lead', quotation: 'Quotation', order: 'SalesOrder', customer: 'Customer' };

function recordType(raw: unknown): RecordType {
  const t = String(raw);
  if (!(TYPES as readonly string[]).includes(t)) throw notFound('Record type');
  return t as RecordType;
}

/** Set a record's status directly, outside the usual workflow. */
router.post('/records/:type/:id/status', async (req, res) => {
  const type = recordType(req.params.type);
  const id = parseId(req.params.id);
  const { status } = z.object({ status: z.string() }).parse(req.body);
  let before: { status: string; number: string };

  if (type === 'lead') {
    if (!LEAD_STATUSES.includes(status as LeadStatus)) throw badRequest('Invalid lead status');
    before = await prisma.lead.findUniqueOrThrow({ where: { id }, select: { status: true, number: true } });
    await prisma.lead.update({ where: { id }, data: { status: status as LeadStatus } });
  } else if (type === 'quotation') {
    if (!QUOTE_STATUSES.includes(status as QuoteStatus)) throw badRequest('Invalid quotation status');
    const q = await prisma.quotation.findUniqueOrThrow({ where: { id }, select: { status: true, number: true, salesOrder: { select: { number: true } } } });
    if (q.salesOrder) throw badRequest(`This quotation became sales order ${q.salesOrder.number}; delete that order first`);
    before = q;
    await prisma.quotation.update({ where: { id }, data: { status: status as QuoteStatus } });
  } else if (type === 'order') {
    if (!ORDER_STATUSES.includes(status as OrderStatus)) throw badRequest('Invalid order status');
    const o = await prisma.salesOrder.findUniqueOrThrow({ where: { id }, select: { status: true, number: true, items: { select: { issuedQty: true } } } });
    if (status === 'CANCELLED' && o.items.some((i) => Number(i.issuedQty) > 0)) {
      throw badRequest('Material has been issued for this order; return it to stock before cancelling');
    }
    before = o;
    await prisma.salesOrder.update({ where: { id }, data: { status: status as OrderStatus } });
  } else {
    throw badRequest('Customers have no status');
  }
  audit(req.user!.id, 'ADMIN_STATUS', ENTITY[type], id, { number: before.number, from: before.status, to: status });
  res.json({ ok: true });
});

/** Delete a record, when nothing else depends on it. A snapshot goes to the audit log. */
router.delete('/records/:type/:id', async (req, res) => {
  const type = recordType(req.params.type);
  const id = parseId(req.params.id);
  let snapshot: unknown;

  if (type === 'lead') {
    const lead = await prisma.lead.findUniqueOrThrow({ where: { id }, include: { _count: { select: { quotations: true } } } });
    if (lead._count.quotations) throw badRequest(`This lead has ${lead._count.quotations} quotation(s); delete them first`);
    snapshot = lead;
    await prisma.lead.delete({ where: { id } });
  } else if (type === 'quotation') {
    const q = await prisma.quotation.findUniqueOrThrow({ where: { id }, include: { items: true, salesOrder: { select: { number: true } } } });
    if (q.salesOrder) throw badRequest(`This quotation became sales order ${q.salesOrder.number}; delete that order first`);
    snapshot = q;
    await prisma.quotation.delete({ where: { id } });
  } else if (type === 'order') {
    const o = await prisma.salesOrder.findUniqueOrThrow({ where: { id }, include: { items: true, _count: { select: { serials: true } } } });
    if (o.items.some((i) => Number(i.issuedQty) > 0) || o._count.serials) {
      throw badRequest('Stock has been issued against this order; return it to stock before deleting the order');
    }
    snapshot = o;
    const photos = await prisma.executionPhoto.findMany({ where: { step: { salesOrderId: id } }, select: { fileName: true } });
    await prisma.$transaction(async (tx) => {
      await tx.salesOrder.delete({ where: { id } });
      // The quotation it came from is approved again, so a new order can be made from it.
      if (o.quotationId) await tx.quotation.update({ where: { id: o.quotationId }, data: { status: 'APPROVED' } });
    });
    // Site photos of its execution stages go with it.
    await Promise.all(photos.map((p) => unlink(path.join(PHOTO_DIR, path.basename(p.fileName))).catch(() => undefined)));
  } else {
    const c = await prisma.customer.findUniqueOrThrow({ where: { id }, include: { _count: { select: { quotations: true, salesOrders: true } } } });
    if (c._count.quotations || c._count.salesOrders) {
      throw badRequest(`This customer has ${c._count.quotations} quotation(s) and ${c._count.salesOrders} order(s); delete them first`);
    }
    snapshot = c;
    await prisma.$transaction(async (tx) => {
      await tx.lead.updateMany({ where: { customerId: id }, data: { customerId: null } });
      await tx.customer.delete({ where: { id } });
    });
  }
  audit(req.user!.id, 'ADMIN_DELETE', ENTITY[type], id, JSON.parse(JSON.stringify(snapshot)));
  res.json({ ok: true, deleted: true });
});

export default router;
