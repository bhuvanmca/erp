import dayjs from 'dayjs';

const inrFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inr0Fmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const numFmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });

/** ₹1,23,456.00 (Indian digit grouping). Accepts Prisma Decimal strings. */
export const inr = (v: unknown) => inrFmt.format(Number(v ?? 0));
export const inr0 = (v: unknown) => inr0Fmt.format(Number(v ?? 0));
export const qty = (v: unknown) => numFmt.format(Number(v ?? 0));
export const date = (v: unknown) => (v ? dayjs(v as string).format('DD MMM YYYY') : '');
export const dateTime = (v: unknown) => (v ? dayjs(v as string).format('DD MMM YYYY, h:mm A') : '');

/** ₹12.5 L / ₹1.2 Cr for dashboard tiles. */
export function inrShort(v: unknown) {
  const n = Number(v ?? 0);
  if (Math.abs(n) >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (Math.abs(n) >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`;
  return inr0(n);
}
