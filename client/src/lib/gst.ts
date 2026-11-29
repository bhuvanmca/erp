/** Client-side preview of the server's GST maths (server/src/lib/gst.ts). The server always recomputes. */
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface Line {
  qty: number;
  rate: number;
  discountPct?: number;
  gstRate: number;
}

export function lineAmounts(l: Line, interState: boolean) {
  const taxable = r2((l.qty || 0) * (l.rate || 0) * (1 - (l.discountPct || 0) / 100));
  const igst = interState ? r2((taxable * (l.gstRate || 0)) / 100) : 0;
  const cgst = interState ? 0 : r2((taxable * (l.gstRate || 0)) / 200);
  return { taxable, cgst, sgst: cgst, igst, total: r2(taxable + 2 * cgst + igst) };
}

export function documentTotals(lines: Line[], interState: boolean) {
  const ls = lines.map((l) => lineAmounts(l, interState));
  const sum = (k: 'taxable' | 'cgst' | 'sgst' | 'igst') => r2(ls.reduce((a, l) => a + l[k], 0));
  const taxableTotal = sum('taxable');
  const cgstTotal = sum('cgst');
  const sgstTotal = sum('sgst');
  const igstTotal = sum('igst');
  const raw = r2(taxableTotal + cgstTotal + sgstTotal + igstTotal);
  const grandTotal = Math.round(raw);
  return { taxableTotal, cgstTotal, sgstTotal, igstTotal, roundOff: r2(grandTotal - raw), grandTotal };
}
