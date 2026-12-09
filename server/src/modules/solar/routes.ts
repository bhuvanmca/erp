import { Router } from 'express';
import { z } from 'zod';
import type { Lead, Prisma } from '@prisma/client';
import { prisma, type Tx } from '../../lib/prisma';
import { parseId } from '../../lib/http';
import { audit } from '../../lib/audit';
import { r2 } from '../../lib/money';
import { requireFeature } from '../../lib/features';
import { requirePermission } from '../../middleware/auth';
import { docWhere, fyRange, viewFilter } from '../../lib/viewFilter';
import { loadLead } from '../leads/routes';
import { getSolarSettings, sizeSystem } from './sizing';

const router = Router();
router.use(requireFeature('solar'));

// ── Settings ───────────────────────────────────────────────────────────────
router.get('/settings', async (_req, res) => {
  res.json(await getSolarSettings());
});

router.put('/settings', requirePermission('settings:write'), async (req, res) => {
  const data = z.object({ genPerKwPerDay: z.number().min(1).max(8), subsidyEnabled: z.boolean() }).parse(req.body);
  const saved = await prisma.solarSetting.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
  audit(req.user!.id, 'UPDATE', 'SolarSetting', 1, data);
  res.json(saved);
});

// ── Product specs ──────────────────────────────────────────────────────────
const specSchema = z.object({
  component: z.enum(['PANEL', 'INVERTER', 'BATTERY', 'STRUCTURE', 'CABLE', 'BOS', 'SERVICE']),
  wattage: z.number().int().positive().optional().nullable(),
  capacityKw: z.number().positive().optional().nullable(),
  bomPerKw: z.number().nonnegative().optional().nullable(),
  bomPerSystem: z.number().nonnegative().optional().nullable(),
});

/** All active products that have solar specs, for the sizing screen. */
router.get('/catalog', requirePermission('products:read', 'quotations:write'), async (_req, res) => {
  const products = await prisma.product.findMany({
    where: { active: true, solarSpec: { isNot: null } },
    include: { solarSpec: true },
    orderBy: { name: 'asc' },
  });
  res.json(products);
});

router.put('/products/:productId/spec', requirePermission('products:write'), async (req, res) => {
  const productId = parseId(req.params.productId);
  const data = specSchema.parse(req.body);
  const spec = await prisma.solarProductSpec.upsert({ where: { productId }, create: { productId, ...data }, update: data });
  audit(req.user!.id, 'UPDATE', 'SolarProductSpec', productId, data);
  res.json(spec);
});

router.delete('/products/:productId/spec', requirePermission('products:write'), async (req, res) => {
  const productId = parseId(req.params.productId);
  await prisma.solarProductSpec.deleteMany({ where: { productId } });
  res.json({ ok: true });
});

// ── Sizing & auto-BOM ──────────────────────────────────────────────────────
router.post('/size', requirePermission('quotations:write'), async (req, res) => {
  const input = z
    .object({
      monthlyUnits: z.number().nonnegative().optional().nullable(),
      systemKw: z.number().nonnegative().optional().nullable(),
      panelProductId: z.number().int(),
      inverterProductId: z.number().int().optional().nullable(),
      batteryProductId: z.number().int().optional().nullable(),
      batteryQty: z.number().int().positive().optional().nullable(),
      customerType: z.string().default('RESIDENTIAL'),
      systemType: z.enum(['ON_GRID', 'OFF_GRID', 'HYBRID']).default('ON_GRID'),
    })
    .parse(req.body);
  res.json(await sizeSystem(input));
});

// ── Site surveys ───────────────────────────────────────────────────────────
const surveySchema = z.object({
  scheduledAt: z.coerce.date(),
  completedAt: z.coerce.date().optional().nullable(),
  surveyorId: z.number().int().optional().nullable(),
  roofType: z.enum(['RCC', 'METAL_SHEET', 'TILE', 'GROUND_MOUNT', 'OTHER']).optional().nullable(),
  usableAreaSqft: z.number().nonnegative().optional().nullable(),
  shading: z.enum(['NONE', 'PARTIAL', 'HEAVY']).optional().nullable(),
  sanctionedLoadKw: z.number().nonnegative().optional().nullable(),
  phase: z.enum(['SINGLE', 'THREE']).optional().nullable(),
  ebConsumerNo: z.string().trim().optional().nullable(),
  recommendedKw: z.number().nonnegative().optional().nullable(),
  notes: z.string().optional().nullable(),
});

router.get('/leads/:leadId/surveys', requirePermission('leads:read', 'leads:write'), async (req, res) => {
  const lead = await loadLead(req, parseId(req.params.leadId));
  res.json(
    await prisma.solarSurvey.findMany({
      where: { leadId: lead.id },
      include: { surveyor: { select: { id: true, name: true } } },
      orderBy: { scheduledAt: 'desc' },
    }),
  );
});

/** A survey's EB number is copied to the lead when the lead does not have one yet. */
async function copyEbNumber(tx: Tx, lead: Lead, ebConsumerNo: string | null | undefined) {
  if (!ebConsumerNo) return;
  const meta = (lead.meta && typeof lead.meta === 'object' && !Array.isArray(lead.meta) ? lead.meta : {}) as Prisma.JsonObject;
  const solar = (meta.solar && typeof meta.solar === 'object' && !Array.isArray(meta.solar) ? meta.solar : {}) as Prisma.JsonObject;
  if (solar.ebConsumerNo) return;
  await tx.lead.update({ where: { id: lead.id }, data: { meta: { ...meta, solar: { ...solar, ebConsumerNo } } } });
}

router.post('/leads/:leadId/surveys', requirePermission('leads:write'), async (req, res) => {
  const lead = await loadLead(req, parseId(req.params.leadId));
  const data = surveySchema.parse(req.body);
  const survey = await prisma.$transaction(async (tx) => {
    const s = await tx.solarSurvey.create({ data: { ...data, leadId: lead.id } });
    await copyEbNumber(tx, lead, data.ebConsumerNo);
    if (['NEW', 'CONTACTED'].includes(lead.status) || data.completedAt) {
      await tx.lead.update({ where: { id: lead.id }, data: { status: data.completedAt ? 'QUALIFIED' : 'CONTACTED' } });
    }
    return s;
  });
  audit(req.user!.id, 'CREATE', 'SolarSurvey', survey.id, { leadId: lead.id });
  res.status(201).json(survey);
});

router.put('/surveys/:id', requirePermission('leads:write'), async (req, res) => {
  const id = parseId(req.params.id);
  const existing = await prisma.solarSurvey.findUniqueOrThrow({ where: { id } });
  const lead = await loadLead(req, existing.leadId);
  const data = surveySchema.partial().parse(req.body);
  const survey = await prisma.$transaction(async (tx) => {
    const s = await tx.solarSurvey.update({ where: { id }, data });
    await copyEbNumber(tx, lead, data.ebConsumerNo);
    if (data.completedAt && ['NEW', 'CONTACTED'].includes(lead.status)) {
      await tx.lead.update({ where: { id: lead.id }, data: { status: 'QUALIFIED' } });
    }
    return s;
  });
  audit(req.user!.id, 'UPDATE', 'SolarSurvey', id, data);
  res.json(survey);
});

// ── Dashboard ──────────────────────────────────────────────────────────────
router.get('/dashboard', requirePermission('orders:read', 'orders:write', 'quotations:read', 'quotations:write'), async (req, res) => {
  // Narrowed by the header's year and customer-type filters, like the main dashboard.
  const now = new Date();
  const f = viewFilter(req.query);
  const period = fyRange(f.fy ?? (now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1));
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const live = { status: { not: 'CANCELLED' as const } };
  const orderF = docWhere(f, 'orderDate');
  const quoteF = docWhere(f, 'quoteDate');
  const [fy, month, pipeline, surveysDue] = await Promise.all([
    prisma.solarSystem.aggregate({ where: { salesOrder: { AND: [live, orderF, { orderDate: period }] } }, _sum: { systemKw: true, subsidyAmount: true }, _count: true }),
    prisma.solarSystem.aggregate({ where: { salesOrder: { AND: [live, orderF, { orderDate: { gte: monthStart } }] } }, _sum: { systemKw: true }, _count: true }),
    prisma.solarSystem.aggregate({ where: { quotation: { ...quoteF, status: { in: ['SENT', 'APPROVED'] } } }, _sum: { systemKw: true } }),
    prisma.solarSurvey.count({
      where: { completedAt: null, scheduledAt: { lte: new Date(now.getTime() + 7 * 86400000) }, ...(f.customerType ? { lead: { customerType: f.customerType } } : {}) },
    }),
  ]);
  res.json({
    kwSoldFy: r2(Number(fy._sum.systemKw ?? 0)),
    systemsFy: fy._count,
    subsidyFy: Number(fy._sum.subsidyAmount ?? 0),
    kwSoldMonth: r2(Number(month._sum.systemKw ?? 0)),
    systemsMonth: month._count,
    kwInPipeline: r2(Number(pipeline._sum.systemKw ?? 0)),
    surveysDueThisWeek: surveysDue,
  });
});

export default router;
