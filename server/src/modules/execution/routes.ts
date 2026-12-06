import { Router } from 'express';
import { z } from 'zod';
import { prisma, type Tx } from '../../lib/prisma';
import { badRequest, paging, parseId, str } from '../../lib/http';
import { phoneSearchDigits } from '../../lib/phone';
import { nextNumber } from '../../lib/numbering';
import { audit } from '../../lib/audit';
import { warrantyEndDate } from '../../lib/warranty';
import { requirePermission } from '../../middleware/auth';
import { OPEN_STATUSES, orderProgress, pipeline, stageState, type Stage, type StageState } from './progress';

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

/** Reads an ISO time from the query string; the client sends its own local day / month boundaries. */
const timeParam = (v: unknown, fallback: Date) => {
  const d = new Date(str(v) ?? '');
  return Number.isNaN(d.getTime()) ? fallback : d;
};

const orderSelect = { select: { id: true, number: true, customer: { select: { name: true, city: true } } } };
const personSelect = { select: { id: true, name: true } };

/**
 * Execution dashboard: orders still being worked on and where each one has got to,
 * open and overdue work per stage, and what is coming up in the next two weeks.
 * An order is in execution while it is not cancelled and its post installation is not done,
 * and it is either open (confirmed / in progress) or already has execution records.
 */
router.get('/dashboard', read, async (req, res) => {
  const serverToday = new Date();
  serverToday.setHours(0, 0, 0, 0);
  const dayStart = timeParam(req.query.dayStart, serverToday);
  const monthStart = timeParam(req.query.monthStart, new Date(serverToday.getFullYear(), serverToday.getMonth(), 1));
  const DAY = 86_400_000;
  const horizon = new Date(dayStart.getTime() + 15 * DAY); // today + the next 14 days

  const statusOnly = { select: { status: true } };
  const orders = await prisma.salesOrder.findMany({
    where: {
      status: { not: 'CANCELLED' },
      postInstallations: { none: { status: 'DONE' } },
      OR: [
        { status: { in: ['CONFIRMED', 'IN_PROGRESS'] } },
        { siteVisits: { some: {} } },
        { dataCollections: { some: {} } },
        { materialOrders: { some: {} } },
        { installations: { some: {} } },
        { postInstallations: { some: {} } },
        { warranties: { some: {} } },
      ],
    },
    orderBy: { orderDate: 'asc' },
    take: 500,
    select: {
      id: true,
      number: true,
      orderDate: true,
      status: true,
      customer: { select: { name: true, city: true } },
      siteVisits: statusOnly,
      dataCollections: statusOnly,
      materialOrders: statusOnly,
      installations: statusOnly,
      postInstallations: statusOnly,
      warranties: { select: { id: true } },
    },
  });

  const rows = orders.map((o) => {
    const states: Record<Stage, StageState> = {
      'site-visits': stageState('site-visits', o.siteVisits.map((r) => r.status)),
      'data-collections': stageState('data-collections', o.dataCollections.map((r) => r.status)),
      'material-orders': stageState('material-orders', o.materialOrders.map((r) => r.status)),
      installations: stageState('installations', o.installations.map((r) => r.status)),
      'post-installations': stageState('post-installations', o.postInstallations.map((r) => r.status)),
      warranties: stageState('warranties', o.warranties.map(() => null)),
    };
    return {
      id: o.id,
      number: o.number,
      orderDate: o.orderDate,
      status: o.status,
      customer: o.customer,
      states,
      ...orderProgress(states),
    };
  });

  // Open and overdue records per stage. A record is overdue when it is still open and its date has passed;
  // for material orders that is the expected delivery date.
  // the open statuses are valid values of each model's own status enum
  const open = (stage: keyof typeof OPEN_STATUSES) => ({ status: { in: OPEN_STATUSES[stage] as never[] } });
  const before = (field: string) => ({ [field]: { lt: dayStart } });
  const [stageCounts, upcomingLists, installedThisMonth, warrantiesExpiring] = await Promise.all([
    Promise.all([
      Promise.all([prisma.siteVisit.count({ where: open('site-visits') }), prisma.siteVisit.count({ where: { ...open('site-visits'), ...before('visitDate') } })]),
      Promise.all([prisma.dataCollection.count({ where: open('data-collections') }), prisma.dataCollection.count({ where: { ...open('data-collections'), ...before('collectedDate') } })]),
      Promise.all([prisma.materialOrder.count({ where: open('material-orders') }), prisma.materialOrder.count({ where: { ...open('material-orders'), ...before('expectedDate') } })]),
      Promise.all([prisma.installation.count({ where: open('installations') }), prisma.installation.count({ where: { ...open('installations'), ...before('startDate') } })]),
      Promise.all([prisma.postInstallation.count({ where: open('post-installations') }), prisma.postInstallation.count({ where: { ...open('post-installations'), ...before('inspectionDate') } })]),
    ]),
    Promise.all([
      prisma.siteVisit.findMany({
        where: { ...open('site-visits'), visitDate: { lt: horizon } },
        orderBy: { visitDate: 'asc' },
        take: 50,
        select: { id: true, number: true, status: true, visitDate: true, salesOrder: orderSelect, assignedTo: personSelect },
      }),
      prisma.dataCollection.findMany({
        where: { ...open('data-collections'), collectedDate: { lt: horizon } },
        orderBy: { collectedDate: 'asc' },
        take: 50,
        select: { id: true, number: true, status: true, collectedDate: true, salesOrder: orderSelect, assignedTo: personSelect },
      }),
      prisma.materialOrder.findMany({
        where: { ...open('material-orders'), expectedDate: { lt: horizon } },
        orderBy: { expectedDate: 'asc' },
        take: 50,
        select: { id: true, number: true, status: true, expectedDate: true, salesOrder: orderSelect, assignedTo: personSelect },
      }),
      prisma.installation.findMany({
        where: { ...open('installations'), startDate: { lt: horizon } },
        orderBy: { startDate: 'asc' },
        take: 50,
        select: { id: true, number: true, status: true, startDate: true, salesOrder: orderSelect, assignedTo: personSelect },
      }),
      prisma.postInstallation.findMany({
        where: { ...open('post-installations'), inspectionDate: { lt: horizon } },
        orderBy: { inspectionDate: 'asc' },
        take: 50,
        select: { id: true, number: true, status: true, inspectionDate: true, salesOrder: orderSelect, assignedTo: personSelect },
      }),
    ]),
    prisma.installation.count({
      where: { status: 'DONE', OR: [{ completedDate: { gte: monthStart } }, { completedDate: null, updatedAt: { gte: monthStart } }] },
    }),
    prisma.warranty.count({ where: { endDate: { gte: dayStart, lt: new Date(dayStart.getTime() + 30 * DAY) } } }),
  ]);

  const stageKeys = ['site-visits', 'data-collections', 'material-orders', 'installations', 'post-installations'] as const;
  const stages = stageKeys.map((stage, i) => ({ stage, open: stageCounts[i][0], overdue: stageCounts[i][1] }));

  const dateFields = ['visitDate', 'collectedDate', 'expectedDate', 'startDate', 'inspectionDate'] as const;
  const upcoming = upcomingLists
    .flatMap((list, i) =>
      list.map((r) => {
        const date = (r as unknown as Record<string, Date>)[dateFields[i]];
        return {
          stage: stageKeys[i],
          id: r.id,
          number: r.number,
          status: r.status,
          date,
          overdue: date < dayStart,
          salesOrder: r.salesOrder,
          assignedTo: r.assignedTo,
        };
      }),
    )
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, 60);

  res.json({
    tiles: {
      inExecution: rows.length,
      notStarted: rows.filter((r) => r.current === null).length,
      overdue: stages.reduce((a, s) => a + s.overdue, 0),
      materialsPending: stages.find((s) => s.stage === 'material-orders')!.open,
      installedThisMonth,
      warrantiesExpiring,
    },
    pipeline: pipeline(rows.map((r) => r.current)),
    stages,
    orders: rows,
    upcoming,
  });
});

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
