import { Router } from 'express';
import { z } from 'zod';
import { prisma, type Tx } from '../../lib/prisma';
import { badRequest, paging, parseId, str } from '../../lib/http';
import { phoneSearchDigits } from '../../lib/phone';
import { nextNumber } from '../../lib/numbering';
import { audit } from '../../lib/audit';
import { warrantyEndDate } from '../../lib/warranty';
import { requirePermission } from '../../middleware/auth';

/*
 * Execution: the work done for a sales order after the sale.
 * Each stage is its own table hanging off SalesOrder and gets the same list / get / create / update / delete API.
 */

const read = requirePermission('execution:read', 'execution:write');
const write = requirePermission('execution:write');

const opt = z.string().trim().optional().nullable();
const date = z.coerce.date();
const optDate = z.coerce.date().optional().nullable();
const execStatus = ['PLANNED', 'IN_PROGRESS', 'DONE', 'CANCELLED'] as const;
const materialStatus = ['REQUESTED', 'ORDERED', 'DELIVERED', 'CANCELLED'] as const;

const common = {
  salesOrderId: z.number().int().positive(),
  assignedToId: z.number().int().positive().optional().nullable(),
  notes: opt,
};

export const siteVisitSchema = z.object({
  ...common,
  visitDate: date,
  status: z.enum(execStatus).default('PLANNED'),
  contactPerson: opt,
  findings: opt,
});

export const dataCollectionSchema = z.object({
  ...common,
  collectedDate: date,
  status: z.enum(execStatus).default('PLANNED'),
  documents: z.array(z.string().trim().min(1)).default([]),
  details: opt,
});

export const materialOrderSchema = z.object({
  ...common,
  orderDate: date,
  expectedDate: optDate,
  deliveredDate: optDate,
  status: z.enum(materialStatus).default('REQUESTED'),
  supplierId: z.number().int().positive().optional().nullable(),
  materials: z.string().trim().min(1, 'List the materials'),
  amount: z.number().nonnegative().optional().nullable(),
});

export const installationSchema = z.object({
  ...common,
  startDate: date,
  completedDate: optDate,
  status: z.enum(execStatus).default('PLANNED'),
  team: opt,
});

export const postInstallationSchema = z.object({
  ...common,
  inspectionDate: date,
  status: z.enum(execStatus).default('PLANNED'),
  handoverDone: z.boolean().default(false),
  // 0 is what a cleared star rating sends
  rating: z.number().int().min(0).max(5).optional().nullable().transform((v) => v || null),
  customerFeedback: opt,
});

export const warrantySchema = z.object({
  ...common,
  productId: z.number().int().positive().optional().nullable(),
  itemDescription: z.string().trim().min(1, 'Describe the item under warranty'),
  serialNo: opt,
  provider: opt,
  startDate: date,
  // left empty, it is worked out from the product's warranty months
  endDate: optDate,
});

type Data = Record<string, unknown>;

interface StageOptions {
  entity: string; // audit label
  prefix: string; // document number prefix
  // Prisma delegates are not structurally compatible with each other, so this stays loosely typed.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delegate: (db: Tx | typeof prisma) => any;
  schema: z.AnyZodObject;
  dateField: string;
  statuses?: readonly string[];
  include?: Record<string, unknown>;
  /** adjusts the data before it is written; `existing` is null on create */
  beforeSave?: (tx: Tx, data: Data, existing: Data | null) => Promise<Data>;
}

const baseInclude = {
  salesOrder: { select: { id: true, number: true, status: true, customer: { select: { id: true, name: true, phone: true, city: true } } } },
  assignedTo: { select: { id: true, name: true } },
};

function stageRouter(o: StageOptions) {
  const router = Router();
  const include = { ...baseInclude, ...o.include };

  router.get('/', read, async (req, res) => {
    const { page, pageSize, skip, take } = paging(req.query);
    const where: Data = {};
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
    const assignedToId = str(req.query.assignedToId);
    if (assignedToId) where.assignedToId = parseId(assignedToId);
    const status = str(req.query.status);
    if (status && o.statuses) {
      const wanted = status.split(',').filter((s) => o.statuses!.includes(s));
      if (wanted.length) where.status = { in: wanted };
    }
    const [data, total] = await Promise.all([
      o.delegate(prisma).findMany({ where, skip, take, orderBy: [{ [o.dateField]: 'desc' }, { id: 'desc' }], include }),
      o.delegate(prisma).count({ where }),
    ]);
    res.json({ data, total, page, pageSize });
  });

  router.get('/:id', read, async (req, res) => {
    res.json(await o.delegate(prisma).findUniqueOrThrow({ where: { id: parseId(req.params.id) }, include }));
  });

  router.post('/', write, async (req, res) => {
    let data: Data = o.schema.parse(req.body);
    const row = await prisma.$transaction(async (tx) => {
      await tx.salesOrder.findUniqueOrThrow({ where: { id: data.salesOrderId as number }, select: { id: true } });
      if (o.beforeSave) data = await o.beforeSave(tx, data, null);
      return o.delegate(tx).create({
        data: { ...data, number: await nextNumber(tx, o.prefix), createdById: req.user!.id },
        include,
      });
    });
    audit(req.user!.id, 'CREATE', o.entity, row.id, data);
    res.status(201).json(row);
  });

  router.put('/:id', write, async (req, res) => {
    const id = parseId(req.params.id);
    let data: Data = o.schema.partial().parse(req.body);
    const row = await prisma.$transaction(async (tx) => {
      const existing = await o.delegate(tx).findUniqueOrThrow({ where: { id } });
      if (o.beforeSave) data = await o.beforeSave(tx, data, existing);
      return o.delegate(tx).update({ where: { id }, data, include });
    });
    audit(req.user!.id, 'UPDATE', o.entity, id, data);
    res.json(row);
  });

  router.delete('/:id', write, async (req, res) => {
    const id = parseId(req.params.id);
    await o.delegate(prisma).delete({ where: { id } });
    audit(req.user!.id, 'DELETE', o.entity, id);
    res.json({ ok: true, deleted: true });
  });

  return router;
}

/** Fills in a missing warranty end date from the product's warranty period. */
async function warrantyBeforeSave(tx: Tx, data: Data, existing: Data | null): Promise<Data> {
  if (data.endDate != null) return data;
  // an update that does not touch the end date keeps the stored one
  if (existing && !('endDate' in data)) return data;
  const merged = { ...existing, ...data };
  const productId = merged.productId as number | null | undefined;
  const product = productId ? await tx.product.findUnique({ where: { id: productId }, select: { warrantyMonths: true } }) : null;
  if (!product?.warrantyMonths) throw badRequest('Enter the warranty end date, or pick a product that has a warranty period');
  return { ...data, endDate: warrantyEndDate(merged.startDate as Date, product.warrantyMonths) };
}

const STAGES = {
  'site-visits': stageRouter({
    entity: 'SiteVisit',
    prefix: 'SV',
    delegate: (db) => db.siteVisit,
    schema: siteVisitSchema,
    dateField: 'visitDate',
    statuses: execStatus,
  }),
  'data-collections': stageRouter({
    entity: 'DataCollection',
    prefix: 'DC',
    delegate: (db) => db.dataCollection,
    schema: dataCollectionSchema,
    dateField: 'collectedDate',
    statuses: execStatus,
  }),
  'material-orders': stageRouter({
    entity: 'MaterialOrder',
    prefix: 'MO',
    delegate: (db) => db.materialOrder,
    schema: materialOrderSchema,
    dateField: 'orderDate',
    statuses: materialStatus,
    include: { supplier: { select: { id: true, name: true } } },
  }),
  installations: stageRouter({
    entity: 'Installation',
    prefix: 'IN',
    delegate: (db) => db.installation,
    schema: installationSchema,
    dateField: 'startDate',
    statuses: execStatus,
  }),
  'post-installations': stageRouter({
    entity: 'PostInstallation',
    prefix: 'PI',
    delegate: (db) => db.postInstallation,
    schema: postInstallationSchema,
    dateField: 'inspectionDate',
    statuses: execStatus,
  }),
  warranties: stageRouter({
    entity: 'Warranty',
    prefix: 'WR',
    delegate: (db) => db.warranty,
    schema: warrantySchema,
    dateField: 'startDate',
    include: { product: { select: { id: true, sku: true, name: true, warrantyMonths: true } } },
    beforeSave: warrantyBeforeSave,
  }),
};

const router = Router();

/** Progress of one sales order through the six stages, for the order page. */
router.get('/orders/:orderId/summary', read, async (req, res) => {
  const salesOrderId = parseId(req.params.orderId);
  const where = { salesOrderId };
  const latest = { orderBy: { id: 'desc' as const }, where };
  const [siteVisits, dataCollections, materialOrders, installations, postInstallations, warranties] = await Promise.all([
    Promise.all([prisma.siteVisit.count({ where }), prisma.siteVisit.findFirst({ ...latest, select: { id: true, number: true, status: true, visitDate: true } })]),
    Promise.all([prisma.dataCollection.count({ where }), prisma.dataCollection.findFirst({ ...latest, select: { id: true, number: true, status: true, collectedDate: true } })]),
    Promise.all([prisma.materialOrder.count({ where }), prisma.materialOrder.findFirst({ ...latest, select: { id: true, number: true, status: true, orderDate: true } })]),
    Promise.all([prisma.installation.count({ where }), prisma.installation.findFirst({ ...latest, select: { id: true, number: true, status: true, startDate: true } })]),
    Promise.all([prisma.postInstallation.count({ where }), prisma.postInstallation.findFirst({ ...latest, select: { id: true, number: true, status: true, inspectionDate: true } })]),
    Promise.all([prisma.warranty.count({ where }), prisma.warranty.findFirst({ orderBy: { endDate: 'desc' }, where, select: { id: true, number: true, endDate: true } })]),
  ]);
  const row = ([count, last]: [number, unknown]) => ({ count, latest: last });
  res.json({
    'site-visits': row(siteVisits),
    'data-collections': row(dataCollections),
    'material-orders': row(materialOrders),
    installations: row(installations),
    'post-installations': row(postInstallations),
    warranties: row(warranties),
  });
});

for (const [path, stage] of Object.entries(STAGES)) router.use(`/${path}`, stage);

export default router;
