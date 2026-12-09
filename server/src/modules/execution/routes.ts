import { Router } from 'express';
import { z } from 'zod';
import type { OrderStatus } from '@prisma/client';
import { prisma, type Tx } from '../../lib/prisma';
import { HttpError, paging, parseId, str } from '../../lib/http';
import { docWhere, viewFilter } from '../../lib/viewFilter';
import { phoneSearchDigits } from '../../lib/phone';
import { nextNumber } from '../../lib/numbering';
import { audit } from '../../lib/audit';
import { requirePermission } from '../../middleware/auth';

/*
 * Execution: the work done for a sales order after the sale, as a checklist of stages.
 * Each stage is its own table hanging off SalesOrder; a stage is done for an order when it has a
 * record there. Ticking a stage creates the record, unticking deletes it.
 */

const read = requirePermission('execution:read', 'execution:write');
const write = requirePermission('execution:write');

interface Stage {
  entity: string; // audit label
  prefix: string; // document number prefix
  relation: 'siteVisits' | 'dataCollections' | 'materialOrders' | 'installations' | 'postInstallations' | 'warranties';
  // Prisma delegates are not structurally compatible with each other, so this stays loosely typed.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delegate: (db: Tx | typeof prisma) => any;
}

const STAGES: Record<string, Stage> = {
  'site-visits': { entity: 'SiteVisit', prefix: 'SV', relation: 'siteVisits', delegate: (db) => db.siteVisit },
  'data-collections': { entity: 'DataCollection', prefix: 'DC', relation: 'dataCollections', delegate: (db) => db.dataCollection },
  'material-orders': { entity: 'MaterialOrder', prefix: 'MO', relation: 'materialOrders', delegate: (db) => db.materialOrder },
  installations: { entity: 'Installation', prefix: 'IN', relation: 'installations', delegate: (db) => db.installation },
  'post-installations': { entity: 'PostInstallation', prefix: 'PI', relation: 'postInstallations', delegate: (db) => db.postInstallation },
  warranties: { entity: 'Warranty', prefix: 'WR', relation: 'warranties', delegate: (db) => db.warranty },
};

const firstRecord = { take: 1, orderBy: { id: 'asc' as const }, select: { createdAt: true } };
const stageInclude = Object.fromEntries(Object.values(STAGES).map((s) => [s.relation, firstRecord]));

/** Replaces the stage relations of an order row with { [stage]: date done | null }. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function withStages(row: any) {
  const stages: Record<string, Date | null> = {};
  for (const [key, s] of Object.entries(STAGES)) {
    stages[key] = row[s.relation]?.[0]?.createdAt ?? null;
    delete row[s.relation];
  }
  return { ...row, stages };
}

const router = Router();

/** Sales orders with the stages done for each. Cancelled orders are left out unless asked for. */
router.get('/orders', read, async (req, res) => {
  const { page, pageSize, skip, take } = paging(req.query);
  const where: Record<string, unknown> = docWhere(viewFilter(req.query), 'orderDate');
  const status = str(req.query.status)?.split(',') as OrderStatus[] | undefined;
  where.status = status ? { in: status } : { not: 'CANCELLED' };
  const q = str(req.query.q);
  if (q) {
    const digits = phoneSearchDigits(q);
    where.OR = [
      { number: { contains: q, mode: 'insensitive' } },
      { subject: { contains: q, mode: 'insensitive' } },
      { customer: { name: { contains: q, mode: 'insensitive' } } },
      ...(digits ? [{ customer: { phone: { contains: digits } } }] : []),
    ];
  }
  const [rows, total] = await Promise.all([
    prisma.salesOrder.findMany({
      where,
      skip,
      take,
      orderBy: { id: 'desc' },
      select: {
        id: true,
        number: true,
        orderDate: true,
        status: true,
        subject: true,
        customer: { select: { id: true, name: true, phone: true, city: true } },
        ...stageInclude,
      },
    }),
    prisma.salesOrder.count({ where }),
  ]);
  res.json({ data: rows.map(withStages), total, page, pageSize });
});

/** The stages done for one sales order, for the order page. */
router.get('/orders/:orderId', read, async (req, res) => {
  const row = await prisma.salesOrder.findUniqueOrThrow({ where: { id: parseId(req.params.orderId) }, select: { id: true, ...stageInclude } });
  res.json(withStages(row).stages);
});

const tickSchema = z.object({ done: z.boolean() });

/** Tick or untick one stage of one sales order. */
router.put('/orders/:orderId/stages/:stage', write, async (req, res) => {
  const stage = STAGES[String(req.params.stage)];
  if (!stage) throw new HttpError(404, 'Unknown execution stage');
  const salesOrderId = parseId(req.params.orderId);
  const { done } = tickSchema.parse(req.body);
  const change = await prisma.$transaction(async (tx) => {
    await tx.salesOrder.findUniqueOrThrow({ where: { id: salesOrderId }, select: { id: true } });
    const existing = await stage.delegate(tx).findFirst({ where: { salesOrderId }, select: { id: true } });
    if (done && !existing) {
      const row = await stage.delegate(tx).create({ data: { salesOrderId, number: await nextNumber(tx, stage.prefix), createdById: req.user!.id } });
      return { action: 'CREATE', id: row.id as number };
    }
    if (!done && existing) {
      await stage.delegate(tx).deleteMany({ where: { salesOrderId } });
      return { action: 'DELETE', id: existing.id as number };
    }
    return null;
  });
  if (change) audit(req.user!.id, change.action, stage.entity, change.id, { salesOrderId });
  res.json({ ok: true });
});

export default router;
