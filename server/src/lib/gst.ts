import { r2, r3 } from './money';

export interface LineInput {
  productId?: number | null;
  description: string;
  hsn?: string | null;
  qty: number;
  unit?: string;
  rate: number;
  discountPct?: number;
  gstRate: number;
}

export interface LineResult extends LineInput {
  unit: string;
  discountPct: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface Totals {
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  roundOff: number;
  grandTotal: number;
}

/** Inter-state supply (IGST) when the place of supply differs from the supplier's state. */
export const isInterState = (supplierStateCode: string, placeOfSupply: string) =>
  supplierStateCode.trim() !== placeOfSupply.trim();

export function computeLine(l: LineInput, interState: boolean): LineResult {
  const qty = r3(l.qty);
  const discountPct = l.discountPct ?? 0;
  const taxable = r2(qty * l.rate * (1 - discountPct / 100));
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  if (interState) {
    igst = r2((taxable * l.gstRate) / 100);
  } else {
    cgst = r2((taxable * l.gstRate) / 200);
    sgst = cgst;
  }
  return { ...l, qty, unit: l.unit ?? 'Nos', discountPct, taxable, cgst, sgst, igst, total: r2(taxable + cgst + sgst + igst) };
}

/** Computes every line and the document totals; the grand total is rounded to the nearest rupee. */
export function computeDocument(lines: LineInput[], interState: boolean): { lines: LineResult[]; totals: Totals } {
  const out = lines.map((l) => computeLine(l, interState));
  const sum = (k: 'taxable' | 'cgst' | 'sgst' | 'igst') => r2(out.reduce((a, l) => a + l[k], 0));
  const taxableTotal = sum('taxable');
  const cgstTotal = sum('cgst');
  const sgstTotal = sum('sgst');
  const igstTotal = sum('igst');
  const raw = r2(taxableTotal + cgstTotal + sgstTotal + igstTotal);
  const grandTotal = Math.round(raw);
  return { lines: out, totals: { taxableTotal, cgstTotal, sgstTotal, igstTotal, roundOff: r2(grandTotal - raw), grandTotal } };
}
