import type { Content, TableCell } from 'pdfmake/interfaces';
import { dateFmt, inr, qtyFmt, renderPdf } from '../../lib/pdf';
import { amountInWordsINR } from '../../lib/words';
import { salesDocExtensions } from '../../lib/extensions';
import { getSettings } from '../settings/routes';

interface DocOptions {
  title: string; // PDF metadata title
  heading: string; // e.g. QUOTATION, shown top right
  meta: string[]; // lines under the heading: number, dates, references
}

/** Quotation PDF. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const quotationPdf = (q: any) =>
  salesDocPdf(q, {
    title: `Quotation ${q.number}`,
    heading: 'QUOTATION',
    meta: [`No: ${q.number}`, `Date: ${dateFmt(q.quoteDate)}`, `Valid until: ${dateFmt(q.validUntil)}`],
  });

/** Sales order PDF. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const orderPdf = (o: any) =>
  salesDocPdf(o, {
    title: `Sales order ${o.number}`,
    heading: 'SALES ORDER',
    meta: [`No: ${o.number}`, `Date: ${dateFmt(o.orderDate)}`, ...(o.quotation ? [`Quotation: ${o.quotation.number}`] : [])],
  });

/** File name for a document's PDF: its number, with slashes made safe. */
export const pdfFileName = (number: string) => `${number.replace(/[/\\]/g, '-')}.pdf`;

/** Layout shared by quotation and sales order PDFs. Prices are shown with GST included. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function salesDocPdf(q: any, o: DocOptions): Promise<Buffer> {
  const s = await getSettings();
  const c = q.customer;

  const head: TableCell[] = ['#', 'Description', 'Qty', 'Price with GST'].map((t) => ({ text: t, bold: true, fillColor: '#eef2f7' }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows: TableCell[][] = q.items.map((i: any, idx: number) => [
    String(idx + 1),
    i.description,
    { text: `${qtyFmt(i.qty)} ${i.unit}`, alignment: 'right' },
    { text: inr(i.total), alignment: 'right' },
  ]);
  const widths = ['auto', '*', 'auto', 'auto'];

  const totals: TableCell[][] = [
    [
      { text: 'Total price (incl. GST)', bold: true, alignment: 'right' },
      { text: `Rs. ${inr(q.grandTotal)}`, bold: true, alignment: 'right' },
    ],
  ];

  const extra: Content[] = salesDocExtensions.flatMap((e) => (e.salesDocPdf ? e.salesDocPdf(q) : []));
  const lines = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join('\n');

  return renderPdf({
    info: { title: o.title },
    content: [
      {
        columns: [
          [
            { text: s.name, fontSize: 16, bold: true },
            { text: lines(s.address, [s.phone, s.email].filter(Boolean).join(' | '), s.website), margin: [0, 2, 0, 0] },
            s.gstin ? { text: `GSTIN: ${s.gstin}`, bold: true, margin: [0, 2, 0, 0] } : '',
          ],
          {
            width: 'auto',
            stack: [
              { text: o.heading, fontSize: 14, bold: true, alignment: 'right', color: '#1f4e79' },
              ...o.meta.map((text) => ({ text, alignment: 'right' as const })),
            ],
          },
        ],
      },
      { canvas: [{ type: 'line', x1: 0, y1: 6, x2: 523, y2: 6, lineWidth: 0.7, lineColor: '#999' }] },
      {
        columns: [
          [
            { text: 'To', bold: true, margin: [0, 8, 0, 2] },
            { text: c.name, bold: true },
            lines(c.address, [c.city, c.district].filter(Boolean).join(', '), `${c.stateName} (${c.stateCode})${c.pincode ? ` - ${c.pincode}` : ''}`, `Ph: ${c.phone}`),
            c.gstin ? `GSTIN: ${c.gstin}` : '',
          ],
          {
            width: 'auto',
            stack: [{ text: `Place of supply: ${q.placeOfSupply}`, alignment: 'right', margin: [0, 8, 0, 0] }],
          },
        ],
      },
      q.subject ? { text: `Subject: ${q.subject}`, bold: true, margin: [0, 8, 0, 0] } : '',
      {
        margin: [0, 8, 0, 0],
        table: { headerRows: 1, widths, body: [head, ...rows] },
        layout: { hLineColor: () => '#ccc', vLineColor: () => '#ccc', paddingTop: () => 3, paddingBottom: () => 3 },
        fontSize: 8,
      },
      {
        columns: [
          { text: amountInWordsINR(Number(q.grandTotal)), italics: true, margin: [0, 8, 12, 0] },
          { width: 'auto', margin: [0, 6, 0, 0], table: { widths: [130, 90], body: totals }, layout: 'noBorders' },
        ],
      },
      ...extra,
      q.notes ? { text: [{ text: 'Notes: ', bold: true }, q.notes], margin: [0, 10, 0, 0] } : '',
      q.terms ? { stack: [{ text: 'Terms & conditions', bold: true }, q.terms], margin: [0, 10, 0, 0] } : '',
      s.bankAccount
        ? {
            stack: [{ text: 'Bank details', bold: true }, lines(s.bankName, `A/c No: ${s.bankAccount}`, s.bankIfsc ? `IFSC: ${s.bankIfsc}` : '')],
            margin: [0, 10, 0, 0],
          }
        : '',
      { text: `For ${s.name}\n\n\n\nAuthorised Signatory`, alignment: 'right', margin: [0, 24, 0, 0] },
    ],
    footer: (page, count) => ({ text: `Page ${page} of ${count}`, alignment: 'center', fontSize: 7, color: '#888' }),
  });
}
