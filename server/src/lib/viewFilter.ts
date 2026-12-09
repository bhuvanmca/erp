import type { CustomerType } from '@prisma/client';
import { badRequest, str } from './http';

/*
 * The year and customer-type filters chosen in the app header, sent by the client as
 * `fy` (start year of an Indian financial year: 2026 = 1 Apr 2026 to 31 Mar 2027) and
 * `customerType`. Either may be absent, meaning all.
 */

const CUSTOMER_TYPES = ['RESIDENTIAL', 'COMMERCIAL', 'INDUSTRIAL', 'AGRICULTURAL', 'INSTITUTIONAL', 'GOVERNMENT'];

export interface ViewFilter {
  /** Date range of the chosen financial year, for a Prisma DateTime filter. */
  range?: { gte: Date; lt: Date };
  fy?: number;
  customerType?: CustomerType;
}

export const fyRange = (fy: number) => ({ gte: new Date(fy, 3, 1), lt: new Date(fy + 1, 3, 1) });

export function viewFilter(query: Record<string, unknown>): ViewFilter {
  const out: ViewFilter = {};
  const fy = str(query.fy);
  if (fy) {
    const n = Number(fy);
    if (!Number.isInteger(n) || n < 2000 || n > 2100) throw badRequest('Invalid financial year');
    out.fy = n;
    out.range = fyRange(n);
  }
  const type = str(query.customerType);
  if (type) {
    if (!CUSTOMER_TYPES.includes(type)) throw badRequest('Invalid customer type');
    out.customerType = type as CustomerType;
  }
  return out;
}

/** Where-fragment for a quotation or sales order: its date field in the year, its customer of the type. */
export function docWhere(f: ViewFilter, dateField: 'quoteDate' | 'orderDate') {
  return {
    ...(f.range ? { [dateField]: f.range } : {}),
    ...(f.customerType ? { customer: { customerType: f.customerType } } : {}),
  };
}

/** Where-fragment for a lead: enquiry date in the year, lead of the type. */
export function leadWhere(f: ViewFilter) {
  return {
    ...(f.range ? { enquiryDate: f.range } : {}),
    ...(f.customerType ? { customerType: f.customerType } : {}),
  };
}
