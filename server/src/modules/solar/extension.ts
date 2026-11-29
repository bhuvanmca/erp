import { z } from 'zod';
import { registerSalesDocExtension } from '../../lib/extensions';
import { inr } from '../../lib/pdf';

const TYPE_LABEL: Record<string, string> = { ON_GRID: 'On-grid', OFF_GRID: 'Off-grid', HYBRID: 'Hybrid' };

export const solarSystemSchema = z.object({
  systemType: z.enum(['ON_GRID', 'OFF_GRID', 'HYBRID']).default('ON_GRID'),
  systemKw: z.number().positive(),
  monthlyUnits: z.number().int().nonnegative().optional().nullable(),
  panelCount: z.number().int().nonnegative().optional().nullable(),
  subsidyAmount: z.number().nonnegative().default(0),
});

const pick = (s: { systemType: string; systemKw: unknown; monthlyUnits: number | null; panelCount: number | null; subsidyAmount: unknown }) => ({
  systemType: s.systemType as 'ON_GRID' | 'OFF_GRID' | 'HYBRID',
  systemKw: Number(s.systemKw),
  monthlyUnits: s.monthlyUnits,
  panelCount: s.panelCount,
  subsidyAmount: Number(s.subsidyAmount),
});

/** Stores the proposed solar system on quotations, copies it to revisions and orders, and prints it. */
export function registerSolarExtension() {
  registerSalesDocExtension({
    key: 'solar',
    feature: 'solar',
    schema: solarSystemSchema.nullable(),
    quotationInclude: { solarSystem: true },
    orderInclude: { solarSystem: true },

    async saveForQuotation(tx, quotationId, data) {
      if (data === null) {
        await tx.solarSystem.deleteMany({ where: { quotationId } });
        return;
      }
      const d = data as z.infer<typeof solarSystemSchema>;
      await tx.solarSystem.upsert({ where: { quotationId }, create: { ...d, quotationId }, update: d });
    },

    async copyQuotation(tx, fromId, toId) {
      const s = await tx.solarSystem.findUnique({ where: { quotationId: fromId } });
      if (s) await tx.solarSystem.create({ data: { ...pick(s), quotationId: toId } });
    },

    async copyToOrder(tx, quotationId, orderId) {
      const s = await tx.solarSystem.findUnique({ where: { quotationId } });
      if (s) await tx.solarSystem.create({ data: { ...pick(s), salesOrderId: orderId } });
    },

    quotationPdf(q) {
      const s = q.solarSystem;
      if (!s) return [];
      const subsidy = Number(s.subsidyAmount);
      const rows = [
        ['System', `${Number(s.systemKw)} kWp ${TYPE_LABEL[s.systemType] ?? s.systemType} solar power plant`],
        ...(s.panelCount ? [['Panels', `${s.panelCount} modules`]] : []),
        ...(s.monthlyUnits ? [['Current consumption', `${s.monthlyUnits} units / month`]] : []),
        ...(subsidy
          ? [
              ['Expected subsidy (PM Surya Ghar)', `Rs. ${inr(subsidy)} - credited by the government to the customer after commissioning`],
              ['Effective cost after subsidy', `Rs. ${inr(Number(q.grandTotal) - subsidy)}`],
            ]
          : []),
      ];
      return [
        {
          margin: [0, 10, 0, 0],
          table: {
            widths: [150, '*'],
            body: [[{ text: 'Solar system summary', bold: true, colSpan: 2, fillColor: '#fff4d6' }, ''], ...rows.map(([k, v]) => [{ text: k, bold: true }, v])],
          },
          layout: { hLineColor: () => '#e0c27a', vLineColor: () => '#e0c27a' },
        },
      ];
    },
  });
}
