import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { r2 } from '../../lib/money';
import { can } from '../../middleware/auth';
import { fyLabel } from '../../lib/numbering';
import { docWhere, fyRange, leadWhere, viewFilter } from '../../lib/viewFilter';

const router = Router();

const monthStart = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), 1);
const fyStart = (d = new Date()) => new Date(d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1, 3, 1);

/**
 * One call for the home screen; each block only appears for users allowed to read that module.
 * The header's year and customer-type filters narrow the lead, quotation and order figures:
 * "financial year" figures use the chosen year (else the current one), and the chart shows that
 * year's twelve months (else the last six).
 */
router.get('/', async (req, res) => {
  const out: Record<string, unknown> = {};
  const now = new Date();
  const f = viewFilter(req.query);
  const fyFrom = f.fy ?? fyStart().getFullYear();
  const period = fyRange(fyFrom);
  out.fy = fyLabel(period.gte);
  const leadF = leadWhere(f);
  const quoteF = docWhere(f, 'quoteDate');
  const orderF = docWhere(f, 'orderDate');
  // "This month" figures: the current month, still within the chosen year if there is one.
  const thisMonth = { gte: monthStart() };

  if (can(req, 'leads:read') || can(req, 'leads:write')) {
    const scope = can(req, 'leads:all') ? {} : { OR: [{ assignedToId: req.user!.id }, { createdById: req.user!.id }] };
    const base = { AND: [scope, leadF] };
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);
    const [open, newThisMonth, dueToday, byStatus] = await Promise.all([
      prisma.lead.count({ where: { ...base, status: { notIn: ['WON', 'LOST'] } } }),
      prisma.lead.count({ where: { AND: [scope, leadF, { enquiryDate: thisMonth }] } }),
      prisma.lead.count({ where: { ...base, status: { notIn: ['WON', 'LOST'] }, nextFollowUpAt: { lte: endOfToday } } }),
      prisma.lead.groupBy({ by: ['status'], where: base, _count: true }),
    ]);
    out.leads = { open, newThisMonth, dueToday, byStatus: byStatus.map((b) => ({ status: b.status, count: b._count })) };
  }

  if (can(req, 'quotations:read') || can(req, 'quotations:write')) {
    const inPeriod = { AND: [quoteF, { quoteDate: period }] };
    const [pipeline, awaitingApproval, decided, converted] = await Promise.all([
      prisma.quotation.aggregate({ where: { ...quoteF, status: { in: ['SENT', 'APPROVED'] } }, _sum: { grandTotal: true }, _count: true }),
      prisma.quotation.count({ where: { ...quoteF, status: 'SENT' } }),
      prisma.quotation.count({ where: { ...inPeriod, status: { in: ['CONVERTED', 'REJECTED', 'EXPIRED'] } } }),
      prisma.quotation.count({ where: { ...inPeriod, status: 'CONVERTED' } }),
    ]);
    out.quotations = {
      pipelineValue: Number(pipeline._sum.grandTotal ?? 0),
      pipelineCount: pipeline._count,
      awaitingApproval,
      conversionRate: decided ? r2((converted / decided) * 100) : null,
    };
  }

  if (can(req, 'orders:read') || can(req, 'orders:write')) {
    const notCancelled = { status: { not: 'CANCELLED' as const } };
    const [month, fy, open] = await Promise.all([
      prisma.salesOrder.aggregate({ where: { AND: [notCancelled, orderF, { orderDate: thisMonth }] }, _sum: { grandTotal: true }, _count: true }),
      prisma.salesOrder.aggregate({ where: { AND: [notCancelled, orderF, { orderDate: period }] }, _sum: { grandTotal: true }, _count: true }),
      prisma.salesOrder.count({ where: { ...orderF, status: { in: ['CONFIRMED', 'IN_PROGRESS'] } } }),
    ]);
    // Monthly order value: the chosen year's twelve months, else the last six.
    const since = f.fy ? period.gte : new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const count = f.fy ? 12 : 6;
    const until = new Date(since.getFullYear(), since.getMonth() + count, 1);
    const rows = await prisma.salesOrder.findMany({
      where: { AND: [notCancelled, orderF, { orderDate: { gte: since, lt: until } }] },
      select: { orderDate: true, grandTotal: true },
    });
    const months = Array.from({ length: count }, (_, i) => {
      const d = new Date(since.getFullYear(), since.getMonth() + i, 1);
      return { key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, value: 0 };
    });
    for (const r of rows) {
      const k = `${r.orderDate.getFullYear()}-${String(r.orderDate.getMonth() + 1).padStart(2, '0')}`;
      const m = months.find((x) => x.key === k);
      if (m) m.value = r2(m.value + Number(r.grandTotal));
    }
    out.orders = {
      monthValue: Number(month._sum.grandTotal ?? 0),
      monthCount: month._count,
      fyValue: Number(fy._sum.grandTotal ?? 0),
      fyCount: fy._count,
      open,
      monthly: months,
    };
  }

  if (can(req, 'inventory:read') || can(req, 'inventory:write')) {
    const products = await prisma.product.findMany({
      where: { type: 'GOODS', active: true },
      select: { purchasePrice: true, reorderLevel: true, stock: { select: { qty: true } } },
    });
    let value = 0;
    let low = 0;
    for (const p of products) {
      const qty = p.stock.reduce((a, s) => a + Number(s.qty), 0);
      value += qty * Number(p.purchasePrice);
      if (Number(p.reorderLevel) > 0 && qty <= Number(p.reorderLevel)) low++;
    }
    out.inventory = { stockValue: r2(value), lowStock: low, products: products.length };
  }

  if (can(req, 'purchase:read') || can(req, 'purchase:write') || can(req, 'purchase:receive')) {
    const [open, pendingValue] = await Promise.all([
      prisma.purchaseOrder.count({ where: { status: { in: ['ORDERED', 'PARTIAL'] } } }),
      prisma.purchaseOrder.aggregate({ where: { status: { in: ['ORDERED', 'PARTIAL'] } }, _sum: { grandTotal: true } }),
    ]);
    out.purchase = { open, openValue: Number(pendingValue._sum.grandTotal ?? 0) };
  }

  res.json(out);
});

export default router;
