import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { computeDocument, isInterState } from '../../lib/gst';
import { getSettings } from '../settings/routes';

export const itemSchema = z.object({
  productId: z.number().int().optional().nullable(),
  description: z.string().trim().min(1),
  hsn: z.string().trim().optional().nullable(),
  qty: z.number().positive(),
  unit: z.string().trim().min(1).default('Nos'),
  rate: z.number().nonnegative(),
  discountPct: z.number().min(0).max(100).default(0),
  gstRate: z.number().min(0).max(40),
});

export type ItemInput = z.infer<typeof itemSchema>;

/**
 * Recomputes every line and total on the server (client totals are never trusted) and works out
 * CGST+SGST vs IGST from the company's state and the place of supply.
 */
export async function priceDocument(customerId: number, items: ItemInput[], placeOfSupply?: string | null) {
  const [settings, customer] = await Promise.all([getSettings(), prisma.customer.findUniqueOrThrow({ where: { id: customerId } })]);
  const pos = placeOfSupply || customer.stateCode;
  const interState = isInterState(settings.stateCode, pos);
  const { lines, totals } = computeDocument(items, interState);
  return {
    settings,
    customer,
    header: { placeOfSupply: pos, isInterState: interState, ...totals },
    items: lines.map((l, i) => ({
      productId: l.productId ?? null,
      description: l.description,
      hsn: l.hsn ?? null,
      qty: l.qty,
      unit: l.unit,
      rate: l.rate,
      discountPct: l.discountPct,
      taxable: l.taxable,
      gstRate: l.gstRate,
      cgst: l.cgst,
      sgst: l.sgst,
      igst: l.igst,
      total: l.total,
      sortOrder: i,
    })),
  };
}

/** Copy-able line fields of a stored quotation/order item. */
export const copyItem = (i: {
  productId: number | null; description: string; hsn: string | null; qty: unknown; unit: string; rate: unknown;
  discountPct: unknown; taxable: unknown; gstRate: unknown; cgst: unknown; sgst: unknown; igst: unknown; total: unknown; sortOrder: number;
}) => ({
  productId: i.productId,
  description: i.description,
  hsn: i.hsn,
  qty: Number(i.qty),
  unit: i.unit,
  rate: Number(i.rate),
  discountPct: Number(i.discountPct),
  taxable: Number(i.taxable),
  gstRate: Number(i.gstRate),
  cgst: Number(i.cgst),
  sgst: Number(i.sgst),
  igst: Number(i.igst),
  total: Number(i.total),
  sortOrder: i.sortOrder,
});
