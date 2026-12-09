import type { z } from 'zod';
import type { Content } from 'pdfmake/interfaces';
import type { Tx } from './prisma';
import type { FeatureKey } from './features';

/**
 * Lets an add-on module attach its own data to core sales documents without the core knowing about it.
 * The request body of a quotation may carry `{ [key]: ... }`; the extension validates and stores it.
 */
export interface SalesDocExtension {
  key: string; // request body key, e.g. "solar"
  feature: FeatureKey;
  schema: z.ZodTypeAny;
  /** Prisma `include` fragments merged into quotation / order reads. */
  quotationInclude: Record<string, unknown>;
  orderInclude: Record<string, unknown>;
  saveForQuotation(tx: Tx, quotationId: number, data: unknown): Promise<void>;
  copyQuotation(tx: Tx, fromQuotationId: number, toQuotationId: number): Promise<void>;
  copyToOrder(tx: Tx, quotationId: number, orderId: number): Promise<void>;
  /** Extra content placed under the item table of the quotation and sales order PDFs. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  salesDocPdf?(doc: any): Content[];
}

export const salesDocExtensions: SalesDocExtension[] = [];

export function registerSalesDocExtension(ext: SalesDocExtension) {
  salesDocExtensions.push(ext);
}

export const mergedInclude = (which: 'quotationInclude' | 'orderInclude') =>
  Object.assign({}, ...salesDocExtensions.map((e) => e[which])) as Record<string, unknown>;
