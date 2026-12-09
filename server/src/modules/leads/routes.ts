import { Router, type Request } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { jsonMeta } from '../../lib/zod';
import { badRequest, forbidden, notFound, paging, parseId, str } from '../../lib/http';
import { leadWhere, viewFilter } from '../../lib/viewFilter';
import { nextNumber } from '../../lib/numbering';
import { audit } from '../../lib/audit';
import { normalizePhone, phoneSchema, phoneSearchDigits } from '../../lib/phone';
import { can, requirePermission } from '../../middleware/auth';
import { getSettings } from '../settings/routes';
import { parseLeadSheet, SheetError, tidyCity } from './import';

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

const asObject = (v: Prisma.JsonValue | null | undefined) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Prisma.JsonObject) : {});

/** Dates of things that already happened; a day of slack covers time-zone differences. */
const pastDate = z.coerce.date().refine((d) => d.getTime() <= Date.now() + 86400000, 'cannot be in the future');

const opt = z.string().trim().optional().nullable();
const leadSchema = z.object({
  name: z.string().trim().max(120).optional().nullable().transform((v) => v || null),
  phone: phoneSchema,
  email: z.string().trim().email().optional().nullable().or(z.literal('').transform(() => null)),
  address: opt,
  city: opt.transform(tidyCity),
  stateCode: z.string().regex(/^\d{2}$/).optional().nullable(),
  stateName: opt,
  source: z.enum(['WALK_IN', 'REFERRAL', 'WEBSITE', 'SOCIAL_MEDIA', 'PHONE_CALL', 'CAMPAIGN', 'DEALER', 'OTHER']).default('OTHER'),
  referredBy: opt.transform((v) => v || null),
  status: z.enum(['NEW', 'CONTACTED', 'QUALIFIED', 'QUOTED', 'WON', 'LOST']).default('NEW'),
  customerType: z.enum(['RESIDENTIAL', 'COMMERCIAL', 'INDUSTRIAL', 'AGRICULTURAL', 'INSTITUTIONAL', 'GOVERNMENT']).default('RESIDENTIAL'),
  requirement: opt,
  expectedValue: z.number().nonnegative().optional().nullable(),
  notes: opt,
  lostReason: opt,
  enquiryDate: pastDate.optional(),
  nextFollowUpAt: z.coerce.date().optional().nullable(),
  assignedToId: z.number().int().optional().nullable(),
  meta: jsonMeta,
});

const OUTCOMES = ['ANSWERED', 'NOT_ANSWERED', 'NOT_REACHABLE', 'CALL_BACK'] as const;

router.get('/', read, async (req, res) => {
  const { page, pageSize, skip, take } = paging(req.query);
  const q = str(req.query.q);
  const where: Prisma.LeadWhereInput = { AND: [scope(req)] };
  const and = where.AND as Prisma.LeadWhereInput[];
  if (q) {
    and.push({
      OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { phone: { contains: phoneSearchDigits(q) ?? q } },
        { number: { contains: q, mode: 'insensitive' } },
        { city: { contains: q, mode: 'insensitive' } },
      ],
    });
  }
  and.push(leadWhere(viewFilter(req.query)));
  // Lost leads (the customer said no) live in the archive, not the working list.
  and.push(req.query.archived === 'true' ? { status: 'LOST' } : { status: { not: 'LOST' } });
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
      orderBy: req.query.archived === 'true' ? [{ updatedAt: 'desc' }, { id: 'desc' }] : [{ enquiryDate: 'desc' }, { id: 'desc' }],
      include: {
        assignedTo: { select: { id: true, name: true } },
        quotations: { select: { id: true, number: true, status: true, grandTotal: true }, orderBy: { id: 'desc' }, take: 1 },
      },
    }),
    prisma.lead.count({ where }),
  ]);
  res.json({ data, total, page, pageSize });
});

/**
 * Other leads with the same mobile number, so the form can warn before a duplicate is saved.
 * Searches all leads, not just the caller's, since the point is to find someone else's lead;
 * only enough is returned to recognise it.
 */
router.get('/duplicates', read, async (req, res) => {
  const phone = normalizePhone(str(req.query.phone));
  if (!phone) return res.json([]);
  const exclude = str(req.query.exclude);
  res.json(
    await prisma.lead.findMany({
      where: { phone, ...(exclude ? { id: { not: parseId(exclude) } } : {}) },
      select: { id: true, number: true, name: true, status: true, enquiryDate: true, assignedTo: { select: { name: true } } },
      orderBy: { id: 'desc' },
      take: 5,
    }),
  );
});

/** Towns already used on leads, most common first, for the city box's suggestions. */
router.get('/cities', read, async (_req, res) => {
  const rows = await prisma.lead.groupBy({
    by: ['city'],
    where: { city: { not: null } },
    _count: { city: true },
    orderBy: { _count: { city: 'desc' } },
    take: 300,
  });
  res.json(rows.map((r) => r.city));
});

/**
 * Bulk import from the office's enquiry spreadsheet. The client reads the .xlsx and sends its rows as
 * plain values (dates as YYYY-MM-DD). With dryRun it only reports what would happen.
 * Rows whose mobile number is already a lead, or repeats an earlier row, are skipped.
 */
router.post('/import', write, async (req, res) => {
  const body = z
    .object({
      rows: z.array(z.array(z.union([z.string().max(5000), z.number(), z.boolean(), z.null()])).max(200)),
      markLost: z.boolean().default(false),
      assignedToId: z.number().int().optional().nullable(),
      dryRun: z.boolean().default(true),
    })
    .parse(req.body);

  let parsed;
  try {
    parsed = parseLeadSheet(body.rows, { markLost: body.markLost });
  } catch (e) {
    if (e instanceof SheetError) throw badRequest(e.message);
    throw e;
  }

  const existing = await prisma.lead.findMany({
    where: { phone: { in: [...new Set(parsed.leads.map((l) => l.phone))] } },
    select: { phone: true, number: true },
  });
  const known = new Map(existing.map((e) => [e.phone, e.number]));
  const seen = new Map<string, number>();
  const ready: typeof parsed.leads = [];
  const skipped: { row: number; reason: string }[] = [];
  for (const l of parsed.leads) {
    if (known.has(l.phone)) skipped.push({ row: l.row, reason: `Already in the ERP as lead ${known.get(l.phone)}` });
    else if (seen.has(l.phone)) skipped.push({ row: l.row, reason: `Same mobile number as row ${seen.get(l.phone)}` });
    else {
      seen.set(l.phone, l.row);
      ready.push(l);
    }
  }

  const summary = {
    columns: parsed.columns,
    ready: ready.length,
    skipped,
    errors: parsed.errors,
    preview: ready.map((l) => ({
      row: l.row,
      name: l.name,
      phone: l.phone,
      city: l.city,
      status: l.status,
      enquiryDate: l.enquiryDate,
      calls: l.followUps.length,
      nextFollowUpAt: l.nextFollowUpAt,
    })),
  };
  if (body.dryRun) return res.json(summary);
  if (!ready.length) throw badRequest('Nothing to import: every row was skipped or had a problem');

  const assignedToId = body.assignedToId ?? req.user!.id;
  if (!(await prisma.user.count({ where: { id: assignedToId, active: true } }))) throw badRequest('Pick an active user to assign the leads to');

  await prisma.$transaction(
    async (tx) => {
      for (const { row: _row, followUps, ...data } of ready) {
        const lead = await tx.lead.create({
          data: { ...data, number: await nextNumber(tx, 'LD'), assignedToId, createdById: req.user!.id },
        });
        if (followUps.length) {
          await tx.leadFollowUp.createMany({
            data: followUps.map((f) => ({ ...f, leadId: lead.id, createdById: req.user!.id })),
          });
        }
      }
    },
    { timeout: 120_000, maxWait: 10_000 }, // a few hundred rows on a Raspberry Pi
  );
  audit(req.user!.id, 'IMPORT', 'Lead', undefined, { count: ready.length, markLost: body.markLost, assignedToId });
  res.status(201).json({ ...summary, imported: ready.length });
});

router.get('/:id', read, async (req, res) => {
  const { id } = await loadLead(req, parseId(req.params.id));
  const lead = await prisma.lead.findUniqueOrThrow({
    where: { id },
    include: {
      assignedTo: { select: { id: true, name: true } },
      customer: true,
      followUps: { orderBy: [{ contactedAt: 'desc' }, { id: 'desc' }] },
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
  // The form sends only the meta keys it edits (e.g. solar); keep the others, such as import details.
  const meta = data.meta ? { ...asObject(before.meta), ...data.meta } : undefined;
  const lead = await prisma.lead.update({ where: { id: before.id }, data: { ...data, meta } });
  audit(req.user!.id, 'UPDATE', 'Lead', lead.id, data);
  res.json(lead);
});

router.post('/:id/follow-ups', write, async (req, res) => {
  const lead = await loadLead(req, parseId(req.params.id));
  const body = z
    .object({
      note: z.string().trim().max(2000).default(''),
      outcome: z.enum(OUTCOMES).optional().nullable(),
      contactedAt: pastDate.optional().nullable(),
      nextAt: z.coerce.date().optional().nullable(),
      status: leadSchema.shape.status.optional(),
    })
    .refine((b) => b.note.length >= 2 || b.outcome, { message: 'Write what happened, or pick how the call went', path: ['note'] })
    .parse(req.body);
  // A call nobody picked up does not count as contact.
  const reached = !body.outcome || !['NOT_ANSWERED', 'NOT_REACHABLE'].includes(body.outcome);
  const status = body.status ?? (lead.status === 'NEW' && reached ? 'CONTACTED' : undefined);
  const [followUp] = await prisma.$transaction([
    prisma.leadFollowUp.create({
      data: {
        leadId: lead.id,
        note: body.note,
        outcome: body.outcome ?? null,
        contactedAt: body.contactedAt ?? new Date(),
        nextAt: body.nextAt,
        createdById: req.user!.id,
      },
    }),
    prisma.lead.update({ where: { id: lead.id }, data: { nextFollowUpAt: body.nextAt ?? null, ...(status ? { status } : {}) } }),
  ]);
  res.status(201).json(followUp);
});

/** Brings an archived (lost) lead back to the working list. */
router.post('/:id/restore', write, async (req, res) => {
  const lead = await loadLead(req, parseId(req.params.id));
  if (lead.status !== 'LOST') throw badRequest('Only archived leads can be restored');
  const quoted = await prisma.quotation.count({ where: { leadId: lead.id } });
  const restored = await prisma.lead.update({
    where: { id: lead.id },
    data: { status: quoted ? 'QUOTED' : 'CONTACTED', lostReason: null },
  });
  audit(req.user!.id, 'RESTORE', 'Lead', lead.id, { from: 'LOST', to: restored.status });
  res.json(restored);
});

/** Creates (or returns) the customer record for a lead so it can be quoted. */
router.post('/:id/customer', write, async (req, res) => {
  const lead = await loadLead(req, parseId(req.params.id));
  if (lead.customerId) return res.json(await prisma.customer.findUniqueOrThrow({ where: { id: lead.customerId } }));
  if (!lead.name || lead.name.length < 2) throw badRequest("Add the customer's name to this lead before creating a quotation");
  const settings = await getSettings();
  const existing = await prisma.customer.findFirst({ where: { phone: lead.phone } });
  const ebConsumerNo = asObject(asObject(lead.meta).solar as Prisma.JsonValue).ebConsumerNo;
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
        meta: typeof ebConsumerNo === 'string' && ebConsumerNo ? { solar: { ebConsumerNo } } : undefined,
      },
    }));
  await prisma.lead.update({ where: { id: lead.id }, data: { customerId: customer.id } });
  audit(req.user!.id, 'CONVERT', 'Lead', lead.id, { customerId: customer.id });
  res.json(customer);
});

export default router;
