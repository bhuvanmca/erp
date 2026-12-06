import { Router } from 'express';
import { z } from 'zod';
import { prisma, type Tx } from '../../lib/prisma';
import { paging, parseId, str } from '../../lib/http';
import { phoneSearchDigits } from '../../lib/phone';
import { nextNumber } from '../../lib/numbering';
import { audit } from '../../lib/audit';
import { requirePermission } from '../../middleware/auth';

/*
 * Execution: the work done for a sales order after the sale.
 * Each stage is its own table hanging off SalesOrder. For now a record is only a number linked
 * to its sales order: the fields of each stage are still to be defined.
 */

const read = requirePermission('execution:read', 'execution:write');
const write = requirePermission('execution:write');

const recordSchema = z.object({ salesOrderId: z.number().int().positive() });

interface StageOptions {
  entity: string; // audit label
  prefix: string; // document number prefix
  // Prisma delegates are not structurally compatible with each other, so this stays loosely typed.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delegate: (db: Tx | typeof prisma) => any;
}

const include = {
  salesOrder: { select: { id: true, number: true, status: true, customer: { select: { id: true, name: true, phone: true, city: true } } } },
};

function stageRouter(o: StageOptions) {
  const router = Router();

  router.get('/', read, async (req, res) => {
    const { page, pageSize, skip, take } = paging(req.query);
    const where: Record<string, unknown> = {};
    const q = str(req.query.q);
    if (q) {
      const digits = phoneSearchDigits(q);
      where.OR = [
        { number: { contains: q, mode: 'insensitive' } },
        { salesOrder: { number: { contains: q, mode: 'insensitive' } } },
        { salesOrder: { customer: { name: { contains: q, mode: 'insensitive' } } } },
        ...(digits ? [{ salesOrder: { customer: { phone: { contains: digits } } } }] : []),
      ];
    }
    const salesOrderId = str(req.query.salesOrderId);
    if (salesOrderId) where.salesOrderId = parseId(salesOrderId);
    const [data, total] = await Promise.all([
      o.delegate(prisma).findMany({ where, skip, take, orderBy: { id: 'desc' }, include }),
      o.delegate(prisma).count({ where }),
    ]);
    res.json({ data, total, page, pageSize });
  });

  router.get('/:id', read, async (req, res) => {
    res.json(await o.delegate(prisma).findUniqueOrThrow({ where: { id: parseId(req.params.id) }, include }));
  });

  router.post('/', write, async (req, res) => {
    const data = recordSchema.parse(req.body);
    const row = await prisma.$transaction(async (tx) => {
      await tx.salesOrder.findUniqueOrThrow({ where: { id: data.salesOrderId }, select: { id: true } });
      return o.delegate(tx).create({ data: { ...data, number: await nextNumber(tx, o.prefix), createdById: req.user!.id }, include });
    });
    audit(req.user!.id, 'CREATE', o.entity, row.id, data);
    res.status(201).json(row);
  });

  router.delete('/:id', write, async (req, res) => {
    const id = parseId(req.params.id);
    await o.delegate(prisma).delete({ where: { id } });
    audit(req.user!.id, 'DELETE', o.entity, id);
    res.json({ ok: true, deleted: true });
  });

  return router;
}

const STAGES = {
  'site-visits': stageRouter({ entity: 'SiteVisit', prefix: 'SV', delegate: (db) => db.siteVisit }),
  'data-collections': stageRouter({ entity: 'DataCollection', prefix: 'DC', delegate: (db) => db.dataCollection }),
  'material-orders': stageRouter({ entity: 'MaterialOrder', prefix: 'MO', delegate: (db) => db.materialOrder }),
  installations: stageRouter({ entity: 'Installation', prefix: 'IN', delegate: (db) => db.installation }),
  'post-installations': stageRouter({ entity: 'PostInstallation', prefix: 'PI', delegate: (db) => db.postInstallation }),
  warranties: stageRouter({ entity: 'Warranty', prefix: 'WR', delegate: (db) => db.warranty }),
};

const router = Router();

/** How many records each stage has for one sales order, and the latest one, for the order page. */
router.get('/orders/:orderId/summary', read, async (req, res) => {
  const where = { salesOrderId: parseId(req.params.orderId) };
  const latest = { where, orderBy: { id: 'desc' as const }, select: { id: true, number: true, createdAt: true } };
  const pairs = await Promise.all([
    Promise.all([prisma.siteVisit.count({ where }), prisma.siteVisit.findFirst(latest)]),
    Promise.all([prisma.dataCollection.count({ where }), prisma.dataCollection.findFirst(latest)]),
    Promise.all([prisma.materialOrder.count({ where }), prisma.materialOrder.findFirst(latest)]),
    Promise.all([prisma.installation.count({ where }), prisma.installation.findFirst(latest)]),
    Promise.all([prisma.postInstallation.count({ where }), prisma.postInstallation.findFirst(latest)]),
    Promise.all([prisma.warranty.count({ where }), prisma.warranty.findFirst(latest)]),
  ]);
  res.json(Object.fromEntries(Object.keys(STAGES).map((stage, i) => [stage, { count: pairs[i][0], latest: pairs[i][1] }])));
});

for (const [path, stage] of Object.entries(STAGES)) router.use(`/${path}`, stage);

export default router;
