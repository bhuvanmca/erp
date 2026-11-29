import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { AVAILABLE_FEATURES, invalidateFeatures } from '../../lib/features';
import { requirePermission } from '../../middleware/auth';

const router = Router();

export async function getSettings() {
  return prisma.companySetting.upsert({
    where: { id: 1 },
    create: { id: 1, name: 'My Company', stateCode: '33', stateName: 'Tamil Nadu' },
    update: {},
  });
}

router.get('/', async (_req, res) => {
  res.json({ ...(await getSettings()), availableFeatures: AVAILABLE_FEATURES });
});

const opt = z.string().trim().optional().nullable();
const featureKeys = AVAILABLE_FEATURES.map((f) => f.key) as [string, ...string[]];

const body = z.object({
  name: z.string().trim().min(2),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'GSTIN format looks wrong')
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
  stateCode: z.string().regex(/^\d{2}$/),
  stateName: z.string().min(2),
  address: opt,
  phone: opt,
  email: opt,
  website: opt,
  bankName: opt,
  bankAccount: opt,
  bankIfsc: opt,
  quoteValidityDays: z.number().int().min(1).max(365),
  quoteTerms: opt,
  features: z.array(z.enum(featureKeys)).default([]),
});

router.put('/', requirePermission('settings:write'), async (req, res) => {
  const data = body.parse(req.body);
  const saved = await prisma.companySetting.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
  invalidateFeatures();
  audit(req.user!.id, 'UPDATE', 'CompanySetting', 1, data);
  res.json({ ...saved, availableFeatures: AVAILABLE_FEATURES });
});

export default router;
