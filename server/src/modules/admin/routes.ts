import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import type { LeadStatus, OrderStatus, Prisma, QuoteStatus } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { badRequest, notFound, paging, parseId, str } from '../../lib/http';
import { phoneSearchDigits } from '../../lib/phone';
import { audit } from '../../lib/audit';
import { requirePermission } from '../../middleware/auth';

/*
 * Super admin tools: system overview, the activity (audit) log, and fixing records — deleting a
 * lead, quotation, sales order or customer, or setting its status outside the usual workflow.
 * Every fix is written to the audit log with a snapshot of the record as it was.
 */

const router = Router();
router.use(requirePermission('system:admin'));

const startedAt = new Date();
/** Where the nightly backups (deploy/backup.sh) are mounted read-only in the api container. */
const BACKUP_DIR = process.env.BACKUP_DIR ?? '/app/backups';

async function latestBackup() {
  try {
    const files = (await readdir(BACKUP_DIR)).filter((f) => /^erp-.*\.sql\.gz$/.test(f));
    const withTimes = await Promise.all(files.map(async (f) => ({ file: f, ...(await stat(path.join(BACKUP_DIR, f))) })));
    withTimes.sort((a, b) => b.mtimeMs - a.mtimeMs);
    const last = withTimes[0];
    return { available: true, count: files.length, latest: last ? { file: last.file, at: last.mtime, bytes: last.size } : null };
  } catch {
    return { available: false, count: 0, latest: null };
  }
}

router.get('/overview', async (_req, res) => {
  const [users, leads, quotations, orders, customers, products, openPOs, dbSize, backups] = await Promise.all([
    prisma.user.count({ where: { active: true } }),
    prisma.lead.count(),
    prisma.quotation.count(),
    prisma.salesOrder.count(),
    prisma.customer.count(),
    prisma.product.count({ where: { active: true } }),
    prisma.purchaseOrder.count({ where: { status: { in: ['ORDERED', 'PARTIAL'] } } }),
    prisma.$queryRaw<{ size: bigint }[]>`SELECT pg_database_size(current_database()) AS size`,
    latestBackup(),
  ]);
  res.json({
    counts: { users, leads, quotations, orders, customers, products, openPOs },
    databaseBytes: Number(dbSize[0]?.size ?? 0),
    startedAt,
    serverTime: new Date(),
    backups,
  });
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
    await prisma.$transaction(async (tx) => {
      await tx.salesOrder.delete({ where: { id } });
      // The quotation it came from is approved again, so a new order can be made from it.
      if (o.quotationId) await tx.quotation.update({ where: { id: o.quotationId }, data: { status: 'APPROVED' } });
    });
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
