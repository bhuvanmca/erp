import { Router, type Request } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { jsonMeta } from '../../lib/zod';
import { badRequest, forbidden, notFound, paging, parseId, str } from '../../lib/http';
import { nextNumber } from '../../lib/numbering';
import { audit } from '../../lib/audit';
import { can, requirePermission } from '../../middleware/auth';
import { getSettings } from '../settings/routes';

const router = Router();
const read = requirePermission('leads:read', 'leads:write');
const write = requirePermission('leads:write');

/** Users without leads:all only see leads assigned to or created by them. */
function scope(req: Request): Prisma.LeadWhereInput {
  if (can(req, 'leads:all')) return {};
  return { OR: [{ assignedToId: req.user!.id }, { createdById: req.user!.id }] };
}

export async function loadLead(req: Request, id: number) {
  const lead = await prisma.lead.findFirst({ where: { id, ...scope(req) } });
  if (!lead) {
    if (await prisma.lead.count({ where: { id } })) throw forbidden('This lead is assigned to someone else');
    throw notFound('Lead');
  }
  return lead;
}

const opt = z.string().trim().optional().nullable();
const leadSchema = z.object({
  name: z.string().trim().min(2),
  phone: z.string().trim().regex(/^(\+91[- ]?)?[0-9]{10}$/, 'Enter a 10-digit mobile number'),
  email: z.string().trim().email().optional().nullable().or(z.literal('').transform(() => null)),
  address: opt,
  city: opt,
  stateCode: z.string().regex(/^\d{2}$/).optional().nullable(),
  stateName: opt,
  source: z.enum(['WALK_IN', 'REFERRAL', 'WEBSITE', 'SOCIAL_MEDIA', 'PHONE_CALL', 'CAMPAIGN', 'DEALER', 'OTHER']).default('OTHER'),
  status: z.enum(['NEW', 'CONTACTED', 'QUALIFIED', 'QUOTED', 'WON', 'LOST']).default('NEW'),
  customerType: z.enum(['RESIDENTIAL', 'COMMERCIAL', 'INDUSTRIAL', 'AGRICULTURAL', 'INSTITUTIONAL', 'GOVERNMENT']).default('RESIDENTIAL'),
  requirement: opt,
  expectedValue: z.number().nonnegative().optional().nullable(),
  notes: opt,
  lostReason: opt,
  nextFollowUpAt: z.coerce.date().optional().nullable(),
  assignedToId: z.number().int().optional().nullable(),
  meta: jsonMeta,
});

router.get('/', read, async (req, res) => {
  const { page, pageSize, skip, take } = paging(req.query);
  const q = str(req.query.q);
  const where: Prisma.LeadWhereInput = { AND: [scope(req)] };
  const and = where.AND as Prisma.LeadWhereInput[];
  if (q) {
    and.push({
      OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q } },
        { number: { contains: q, mode: 'insensitive' } },
        { city: { contains: q, mode: 'insensitive' } },
      ],
    });
  }
  const status = str(req.query.status);
  if (status) and.push({ status: { in: status.split(',') as Prisma.EnumLeadStatusFilter['in'] } });
  const assignedToId = str(req.query.assignedToId);
  if (assignedToId) and.push({ assignedToId: parseId(assignedToId) });
  if (req.query.dueToday === 'true') {
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    and.push({ nextFollowUpAt: { lte: end }, status: { notIn: ['WON', 'LOST'] } });
  }
  const [data, total] = await Promise.all([
    prisma.lead.findMany({
      where,
      skip,
      take,
      orderBy: { createdAt: 'desc' },
      include: { assignedTo: { select: { id: true, name: true } } },
    }),
    prisma.lead.count({ where }),
  ]);
  res.json({ data, total, page, pageSize });
});

router.get('/:id', read, async (req, res) => {
  const { id } = await loadLead(req, parseId(req.params.id));
  const lead = await prisma.lead.findUniqueOrThrow({
    where: { id },
    include: {
      assignedTo: { select: { id: true, name: true } },
      customer: true,
      followUps: { orderBy: { createdAt: 'desc' } },
      quotations: { select: { id: true, number: true, status: true, grandTotal: true, quoteDate: true }, orderBy: { id: 'desc' } },
    },
  });
  res.json(lead);
});

router.post('/', write, async (req, res) => {
  const data = leadSchema.parse(req.body);
  const lead = await prisma.$transaction(async (tx) =>
    tx.lead.create({
      data: {
        ...data,
        number: await nextNumber(tx, 'LD'),
        assignedToId: data.assignedToId ?? req.user!.id,
        createdById: req.user!.id,
      },
    }),
  );
  audit(req.user!.id, 'CREATE', 'Lead', lead.id, { number: lead.number });
  res.status(201).json(lead);
});

router.put('/:id', write, async (req, res) => {
  const before = await loadLead(req, parseId(req.params.id));
  const data = leadSchema.partial().parse(req.body);
  if (data.status === 'LOST' && !(data.lostReason ?? before.lostReason)) throw badRequest('Give a reason for losing this lead');
  const lead = await prisma.lead.update({ where: { id: before.id }, data });
  audit(req.user!.id, 'UPDATE', 'Lead', lead.id, data);
  res.json(lead);
});

router.post('/:id/follow-ups', write, async (req, res) => {
  const lead = await loadLead(req, parseId(req.params.id));
  const body = z
    .object({ note: z.string().trim().min(2), nextAt: z.coerce.date().optional().nullable(), status: leadSchema.shape.status.optional() })
    .parse(req.body);
  const status = body.status ?? (lead.status === 'NEW' ? 'CONTACTED' : undefined);
  const [followUp] = await prisma.$transaction([
    prisma.leadFollowUp.create({ data: { leadId: lead.id, note: body.note, nextAt: body.nextAt, createdById: req.user!.id } }),
    prisma.lead.update({ where: { id: lead.id }, data: { nextFollowUpAt: body.nextAt ?? null, ...(status ? { status } : {}) } }),
  ]);
  res.status(201).json(followUp);
});

/** Creates (or returns) the customer record for a lead so it can be quoted. */
router.post('/:id/customer', write, async (req, res) => {
  const lead = await loadLead(req, parseId(req.params.id));
  if (lead.customerId) return res.json(await prisma.customer.findUniqueOrThrow({ where: { id: lead.customerId } }));
  const settings = await getSettings();
  const existing = await prisma.customer.findFirst({ where: { phone: lead.phone } });
  const customer =
    existing ??
    (await prisma.customer.create({
      data: {
        name: lead.name,
        phone: lead.phone,
        email: lead.email,
        address: lead.address,
        city: lead.city,
        stateCode: lead.stateCode ?? settings.stateCode,
        stateName: lead.stateName ?? settings.stateName,
        customerType: lead.customerType,
      },
    }));
  await prisma.lead.update({ where: { id: lead.id }, data: { customerId: customer.id } });
  audit(req.user!.id, 'CONVERT', 'Lead', lead.id, { customerId: customer.id });
  res.json(customer);
});

export default router;
