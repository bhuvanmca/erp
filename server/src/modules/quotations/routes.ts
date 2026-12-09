import { Router, type Request } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma, type Tx } from '../../lib/prisma';
import { badRequest, forbidden, paging, parseId, str } from '../../lib/http';
import { docWhere, viewFilter } from '../../lib/viewFilter';
import { phoneSearchDigits } from '../../lib/phone';
import { nextNumber } from '../../lib/numbering';
import { audit } from '../../lib/audit';
import { getFeatures } from '../../lib/features';
import { mergedInclude, salesDocExtensions } from '../../lib/extensions';
import { can, requirePermission } from '../../middleware/auth';
import { copyItem, itemSchema, priceDocument } from './service';
import { pdfFileName, quotationPdf } from './pdf';
import rateLimit from 'express-rate-limit';
import { config } from '../../config';
import { notFound } from '../../lib/http';
import { dateFmt, inr } from '../../lib/pdf';
import { shareToken, verifyShareToken, whatsappNumber } from '../../lib/share';
import { getSettings } from '../settings/routes';

const inrText = (v: unknown) => `Rs. ${inr(v)}`;

const router = Router();
const read = requirePermission('quotations:read', 'quotations:write');
const write = requirePermission('quotations:write');

const quoteSchema = z.object({
  customerId: z.number().int(),
  leadId: z.number().int().optional().nullable(),
  subject: z.string().trim().optional().nullable(),
  quoteDate: z.coerce.date().optional(),
  validUntil: z.coerce.date().optional(),
  placeOfSupply: z.string().regex(/^\d{2}$/).optional().nullable(),
  notes: z.string().optional().nullable(),
  terms: z.string().optional().nullable(),
  items: z.array(itemSchema).min(1, 'Add at least one item'),
});

const detailInclude = () =>
  ({
    items: { orderBy: { sortOrder: 'asc' }, include: { product: { select: { id: true, sku: true, name: true } } } },
    customer: true,
    lead: { select: { id: true, number: true, name: true, phone: true, email: true } },
    salesOrder: { select: { id: true, number: true } },
    ...mergedInclude('quotationInclude'),
  }) as Prisma.QuotationInclude;

const getDetail = (id: number) => prisma.quotation.findUniqueOrThrow({ where: { id }, include: detailInclude() });

/** Runs each enabled add-on's save hook for the keys present in the request body. */
async function saveExtensions(tx: Tx, req: Request, quotationId: number) {
  const features = await getFeatures();
  for (const ext of salesDocExtensions) {
    if (req.body?.[ext.key] === undefined || !features.includes(ext.feature)) continue;
    await ext.saveForQuotation(tx, quotationId, ext.schema.parse(req.body[ext.key]));
  }
}

router.get('/', read, async (req, res) => {
  const { page, pageSize, skip, take } = paging(req.query);
  const q = str(req.query.q);
  const where: Prisma.QuotationWhereInput = docWhere(viewFilter(req.query), 'quoteDate');
  if (q) {
    where.OR = [
      { number: { contains: q, mode: 'insensitive' } },
      { subject: { contains: q, mode: 'insensitive' } },
      { customer: { name: { contains: q, mode: 'insensitive' } } },
      { customer: { phone: { contains: phoneSearchDigits(q) ?? q } } },
    ];
  }
  const status = str(req.query.status);
  if (status) where.status = { in: status.split(',') as Prisma.EnumQuoteStatusFilter['in'] };
  const customerId = str(req.query.customerId);
  if (customerId) where.customerId = parseId(customerId);
  const [data, total] = await Promise.all([
    prisma.quotation.findMany({
      where,
      skip,
      take,
      orderBy: { id: 'desc' },
      include: { customer: { select: { id: true, name: true, phone: true } }, ...mergedInclude('quotationInclude') },
    }),
    prisma.quotation.count({ where }),
  ]);
  res.json({ data, total, page, pageSize });
});

router.get('/:id', read, async (req, res) => {
  res.json(await getDetail(parseId(req.params.id)));
});

router.post('/', write, async (req, res) => {
  const body = quoteSchema.parse(req.body);
  const priced = await priceDocument(body.customerId, body.items, body.placeOfSupply);
  const quoteDate = body.quoteDate ?? new Date();
  const validUntil = body.validUntil ?? new Date(quoteDate.getTime() + priced.settings.quoteValidityDays * 86400000);
  const id = await prisma.$transaction(async (tx) => {
    const q = await tx.quotation.create({
      data: {
        number: await nextNumber(tx, 'QT', quoteDate),
        customerId: body.customerId,
        leadId: body.leadId,
        subject: body.subject,
        quoteDate,
        validUntil,
        notes: body.notes,
        terms: body.terms ?? priced.settings.quoteTerms,
        createdById: req.user!.id,
        ...priced.header,
        items: { create: priced.items },
      },
    });
    await saveExtensions(tx, req, q.id);
    if (body.leadId) await tx.lead.update({ where: { id: body.leadId }, data: { customerId: body.customerId } });
    return q.id;
  });
  const quote = await getDetail(id);
  audit(req.user!.id, 'CREATE', 'Quotation', id, { number: quote.number, grandTotal: quote.grandTotal });
  res.status(201).json(quote);
});

router.put('/:id', write, async (req, res) => {
  const id = parseId(req.params.id);
  const existing = await prisma.quotation.findUniqueOrThrow({ where: { id } });
  if (!['DRAFT', 'SENT'].includes(existing.status)) throw badRequest(`A ${existing.status.toLowerCase()} quotation cannot be edited — create a revision`);
  const body = quoteSchema.parse(req.body);
  const priced = await priceDocument(body.customerId, body.items, body.placeOfSupply);
  await prisma.$transaction(async (tx) => {
    await tx.quotationItem.deleteMany({ where: { quotationId: id } });
    await tx.quotation.update({
      where: { id },
      data: {
        customerId: body.customerId,
        leadId: body.leadId,
        subject: body.subject,
        quoteDate: body.quoteDate,
        validUntil: body.validUntil,
        notes: body.notes,
        terms: body.terms,
        ...priced.header,
        items: { create: priced.items },
      },
    });
    await saveExtensions(tx, req, id);
  });
  const quote = await getDetail(id);
  audit(req.user!.id, 'UPDATE', 'Quotation', id, { grandTotal: quote.grandTotal });
  res.json(quote);
});

const TRANSITIONS: Record<string, string[]> = {
  DRAFT: ['SENT', 'APPROVED', 'EXPIRED'],
  SENT: ['APPROVED', 'REJECTED', 'EXPIRED', 'DRAFT'],
  APPROVED: ['REJECTED', 'EXPIRED'],
  REJECTED: ['DRAFT'],
  EXPIRED: ['DRAFT'],
  CONVERTED: [],
};

router.post('/:id/status', read, async (req, res) => {
  const id = parseId(req.params.id);
  const { status } = z.object({ status: z.enum(['DRAFT', 'SENT', 'APPROVED', 'REJECTED', 'EXPIRED']) }).parse(req.body);
  const q = await prisma.quotation.findUniqueOrThrow({ where: { id } });
  if (!TRANSITIONS[q.status].includes(status)) throw badRequest(`Cannot change a ${q.status} quotation to ${status}`);
  if (status === 'APPROVED' && !can(req, 'quotations:approve')) throw forbidden('Only approvers can approve quotations');
  if (status !== 'APPROVED' && !can(req, 'quotations:write')) throw forbidden();
  await prisma.$transaction(async (tx) => {
    await tx.quotation.update({
      where: { id },
      data: { status, ...(status === 'APPROVED' ? { approvedById: req.user!.id, approvedAt: new Date() } : {}) },
    });
    if (q.leadId && (status === 'SENT' || status === 'APPROVED')) await markLeadQuoted(tx, q.leadId);
    if (q.leadId && status === 'REJECTED') await archiveLead(tx, q.leadId, q.id, q.number);
    if (q.leadId && q.status === 'REJECTED') await reopenLead(tx, q.leadId);
  });
  audit(req.user!.id, 'STATUS', 'Quotation', id, { from: q.status, to: status });
  res.json(await getDetail(id));
});

/** New editable version (…-R2) of a quotation; the old one is marked expired. */
router.post('/:id/revise', write, async (req, res) => {
  const id = parseId(req.params.id);
  const old = await prisma.quotation.findUniqueOrThrow({ where: { id }, include: { items: true } });
  if (old.status === 'CONVERTED') throw badRequest('This quotation is already converted to an order');
  const baseNumber = old.number.replace(/-R\d+$/, '');
  const newId = await prisma.$transaction(async (tx) => {
    const latest = await tx.quotation.findFirst({
      where: { OR: [{ number: baseNumber }, { number: { startsWith: `${baseNumber}-R` } }] },
      orderBy: { version: 'desc' },
    });
    const version = (latest?.version ?? old.version) + 1;
    const q = await tx.quotation.create({
      data: {
        number: `${baseNumber}-R${version}`,
        version,
        parentId: old.id,
        leadId: old.leadId,
        customerId: old.customerId,
        subject: old.subject,
        validUntil: new Date(Date.now() + (old.validUntil.getTime() - old.quoteDate.getTime())),
        placeOfSupply: old.placeOfSupply,
        isInterState: old.isInterState,
        taxableTotal: old.taxableTotal,
        cgstTotal: old.cgstTotal,
        sgstTotal: old.sgstTotal,
        igstTotal: old.igstTotal,
        roundOff: old.roundOff,
        grandTotal: old.grandTotal,
        notes: old.notes,
        terms: old.terms,
        meta: old.meta ?? undefined,
        createdById: req.user!.id,
        items: { create: old.items.map(copyItem) },
      },
    });
    for (const ext of salesDocExtensions) await ext.copyQuotation(tx, old.id, q.id);
    if (!['REJECTED', 'EXPIRED'].includes(old.status)) await tx.quotation.update({ where: { id: old.id }, data: { status: 'EXPIRED' } });
    if (old.leadId) await reopenLead(tx, old.leadId); // revising means the customer is talking again
    return q.id;
  });
  audit(req.user!.id, 'REVISE', 'Quotation', id, { newId });
  res.status(201).json(await getDetail(newId));
});

router.post('/:id/convert', requirePermission('orders:write'), async (req, res) => {
  const id = parseId(req.params.id);
  const q = await prisma.quotation.findUniqueOrThrow({ where: { id }, include: { items: true } });
  if (q.status !== 'APPROVED') throw badRequest('Only an approved quotation can be converted to an order');
  const order = await prisma.$transaction(async (tx) => {
    const o = await tx.salesOrder.create({
      data: {
        number: await nextNumber(tx, 'SO'),
        quotationId: q.id,
        customerId: q.customerId,
        subject: q.subject,
        placeOfSupply: q.placeOfSupply,
        isInterState: q.isInterState,
        taxableTotal: q.taxableTotal,
        cgstTotal: q.cgstTotal,
        sgstTotal: q.sgstTotal,
        igstTotal: q.igstTotal,
        roundOff: q.roundOff,
        grandTotal: q.grandTotal,
        notes: q.notes,
        meta: q.meta ?? undefined,
        createdById: req.user!.id,
        items: { create: q.items.map(copyItem) },
      },
    });
    for (const ext of salesDocExtensions) await ext.copyToOrder(tx, q.id, o.id);
    await tx.quotation.update({ where: { id }, data: { status: 'CONVERTED' } });
    if (q.leadId) await tx.lead.update({ where: { id: q.leadId }, data: { status: 'WON' } });
    return o;
  });
  audit(req.user!.id, 'CONVERT', 'Quotation', id, { orderId: order.id, orderNumber: order.number });
  res.status(201).json(order);
});

router.delete('/:id', write, async (req, res) => {
  const id = parseId(req.params.id);
  const q = await prisma.quotation.findUniqueOrThrow({ where: { id } });
  if (q.status !== 'DRAFT') throw badRequest('Only draft quotations can be deleted');
  await prisma.quotation.delete({ where: { id } });
  audit(req.user!.id, 'DELETE', 'Quotation', id, { number: q.number });
  res.json({ ok: true });
});

router.get('/:id/pdf', read, async (req, res) => {
  const quote = await getDetail(parseId(req.params.id));
  const pdf = await quotationPdf(quote);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${pdfFileName(quote.number)}"`);
  res.send(pdf);
});

// ---- Sending to the customer: staff open a pre-filled email or WhatsApp message containing a PDF link ----

function markLeadQuoted(tx: Tx, leadId: number) {
  return tx.lead.updateMany({ where: { id: leadId, status: { notIn: ['WON', 'LOST'] } }, data: { status: 'QUOTED' } });
}

/**
 * The customer rejected a quotation: the lead goes to the archive (LOST), unless another quotation
 * for it is still open or it has already been won.
 */
async function archiveLead(tx: Tx, leadId: number, quoteId: number, number: string) {
  const open = await tx.quotation.count({ where: { leadId, id: { not: quoteId }, status: { in: ['DRAFT', 'SENT', 'APPROVED'] } } });
  if (open) return;
  await tx.lead.updateMany({
    where: { id: leadId, status: { notIn: ['WON', 'LOST'] } },
    data: { status: 'LOST', lostReason: `Quotation ${number} rejected`, nextFollowUpAt: null },
  });
}

/** A rejected quotation was reopened or revised: an archived lead comes back as QUOTED. */
function reopenLead(tx: Tx, leadId: number) {
  return tx.lead.updateMany({ where: { id: leadId, status: 'LOST' }, data: { status: 'QUOTED', lostReason: null } });
}

/** After sending: a draft becomes SENT, the lead moves to QUOTED and gets a follow-up note. */
async function recordSent(quote: { id: number; status: string; leadId: number | null }, note: string, userId: number) {
  await prisma.$transaction(async (tx) => {
    if (quote.status === 'DRAFT') await tx.quotation.update({ where: { id: quote.id }, data: { status: 'SENT' } });
    if (quote.leadId) {
      await markLeadQuoted(tx, quote.leadId);
      await tx.leadFollowUp.create({ data: { leadId: quote.leadId, note, createdById: userId } });
    }
  });
}

/** Public link to the quotation PDF for the customer; `origin` is the address the ERP is open on. */
function publicPdfUrl(id: number, origin: string | undefined) {
  const base = config.publicUrl || origin || '';
  return `${base}/api/public/quotations/${id}/${shareToken('quotation', id)}`;
}

/** Contact details and ready-made messages for the send dialogs. Lead contact first, then the customer's. */
router.get('/:id/send-info', write, async (req, res) => {
  const q = await getDetail(parseId(req.params.id));
  const origin = z.string().url().regex(/^https?:\/\//).optional().catch(undefined).parse(req.query.origin);
  const s = await getSettings();
  const name = q.lead?.name || q.customer.name;
  const total = inrText(q.grandTotal);
  const what = q.subject ? ` for ${q.subject}` : '';
  const pdfUrl = publicPdfUrl(q.id, origin);
  const sign = [s.name, s.phone].filter(Boolean).join('\n');
  res.json({
    email: q.lead?.email || q.customer.email || '',
    phone: q.lead?.phone || q.customer.phone || '',
    whatsappPhone: whatsappNumber(q.lead?.phone || q.customer.phone),
    pdfUrl,
    emailSubject: `Quotation ${q.number}${what} from ${s.name}`,
    emailBody:
      `Dear ${name},\n\nThank you for your enquiry. Our quotation ${q.number}${what} for ${total},` +
      ` valid until ${dateFmt(q.validUntil)}, can be viewed and downloaded here:\n${pdfUrl}\n\n` +
      `Please call or reply to this email if you have any questions.\n\nRegards,\n${sign}`,
    whatsappText:
      `Dear ${name},\n\nThank you for your enquiry. Here is our quotation ${q.number}${what} for ${total},` +
      ` valid until ${dateFmt(q.validUntil)}:\n${pdfUrl}\n\nRegards,\n${sign}`,
  });
});

/** Called when staff open the pre-filled email or WhatsApp message, so the quotation and lead show it was sent. */
router.post('/:id/shared', write, async (req, res) => {
  const id = parseId(req.params.id);
  const body = z.object({ channel: z.enum(['email', 'whatsapp']), to: z.string().trim().min(1).max(200) }).parse(req.body);
  const q = await getDetail(id);
  if (q.status === 'CONVERTED') throw badRequest('This quotation is already converted to an order');
  const how = body.channel === 'email' ? 'emailed' : 'shared on WhatsApp';
  await recordSent(q, `Quotation ${q.number} ${how} to ${body.to}`, req.user!.id);
  audit(req.user!.id, body.channel === 'email' ? 'EMAIL' : 'WHATSAPP', 'Quotation', id, { to: body.to });
  res.json(await getDetail(id));
});

/** No login: the customer opens this from the link in their WhatsApp message. Mounted at /api/public/quotations. */
export const publicQuotationRoutes = Router();
publicQuotationRoutes.use(rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }));
publicQuotationRoutes.get('/:id/:token', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0 || !verifyShareToken('quotation', id, String(req.params.token))) throw notFound('Quotation');
  const quote = await prisma.quotation.findUnique({ where: { id }, include: detailInclude() });
  if (!quote) throw notFound('Quotation');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${pdfFileName(quote.number)}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.send(await quotationPdf(quote));
});

export default router;
