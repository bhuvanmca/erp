import writeXlsxFile, { type Row } from 'write-excel-file/node';
import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';

/*
 * All business data as one Excel workbook, a sheet per table, for keeping a copy outside the ERP
 * or for an accountant. Not a backup: the nightly .sql.gz backups are what restores the system.
 */

type Plain = Record<string, unknown>;

/** A cell value: Decimals become numbers, related records their name/number, JSON a string. */
function cell(v: unknown): Row[number] {
  if (v == null) return null;
  if (v instanceof Prisma.Decimal) return v.toNumber();
  if (v instanceof Date) return v;
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  if (typeof v === 'object') {
    const o = v as Plain;
    if (typeof o.name === 'string') return o.name;
    if (typeof o.number === 'string') return o.number;
    return JSON.stringify(v);
  }
  return String(v);
}

/** Header row (the fields, in order) and one row per record. */
function toRows(records: Plain[]): Row[] {
  if (!records.length) return [[{ value: 'No records', fontWeight: 'bold' }]];
  const keys = Object.keys(records[0]);
  return [
    keys.map((k) => ({ value: k, fontWeight: 'bold' as const })),
    ...records.map((r) => keys.map((k) => {
      const v = cell(r[k]);
      return v instanceof Date ? { value: v, format: 'dd mmm yyyy hh:mm' } : v;
    })),
  ];
}

const named = { select: { name: true } } as const;
const numbered = { select: { number: true } } as const;

export async function exportWorkbook(): Promise<Buffer> {
  const [customers, leads, products, stock, quotations, quotationItems, orders, orderItems, purchaseOrders, suppliers, steps] = await Promise.all([
    prisma.customer.findMany({ orderBy: { id: 'asc' } }),
    prisma.lead.findMany({ orderBy: { id: 'asc' }, include: { assignedTo: named, customer: named } }),
    prisma.product.findMany({ orderBy: { id: 'asc' }, include: { category: named } }),
    prisma.stockItem.findMany({ include: { product: { select: { sku: true, name: true } }, warehouse: named } }),
    prisma.quotation.findMany({ orderBy: { id: 'asc' }, include: { customer: named, lead: numbered } }),
    prisma.quotationItem.findMany({ orderBy: [{ quotationId: 'asc' }, { sortOrder: 'asc' }], include: { quotation: numbered } }),
    prisma.salesOrder.findMany({ orderBy: { id: 'asc' }, include: { customer: named, quotation: numbered } }),
    prisma.salesOrderItem.findMany({ orderBy: [{ orderId: 'asc' }, { sortOrder: 'asc' }], include: { order: numbered } }),
    prisma.purchaseOrder.findMany({ orderBy: { id: 'asc' }, include: { supplier: named, warehouse: named } }),
    prisma.supplier.findMany({ orderBy: { id: 'asc' } }),
    prisma.executionStep.findMany({
      orderBy: [{ salesOrderId: 'asc' }, { stageId: 'asc' }],
      include: { salesOrder: numbered, stage: named, doneBy: named, _count: { select: { photos: true } } },
    }),
  ]);
  const executionRows = steps.map((s) => ({
    order: s.salesOrder.number, stage: s.stage.name, done: !!s.doneAt, doneAt: s.doneAt, doneBy: s.doneBy?.name ?? null, note: s.note, photos: s._count.photos,
  }));
  // Stock rows: name the product by SKU and name rather than its id.
  const stockRows = stock.map(({ product, warehouse, ...s }) => ({ sku: product.sku, product: product.name, warehouse: warehouse.name, ...s }));

  const sheets: [string, Plain[]][] = [
    ['Customers', customers],
    ['Leads', leads],
    ['Products', products],
    ['Stock', stockRows],
    ['Quotations', quotations],
    ['Quotation items', quotationItems],
    ['Sales orders', orders],
    ['Order items', orderItems],
    ['Execution', executionRows],
    ['Purchase orders', purchaseOrders],
    ['Suppliers', suppliers],
  ];
  return writeXlsxFile(sheets.map(([sheet, records]) => ({ sheet, data: toRows(records), stickyRowsCount: 1 }))).toBuffer();
}
