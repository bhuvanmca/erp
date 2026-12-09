import type { Content, TableCell } from 'pdfmake/interfaces';
import { dateFmt, inr, qtyFmt, renderPdf } from '../../lib/pdf';
import { amountInWordsINR } from '../../lib/words';
import { salesDocExtensions } from '../../lib/extensions';
import { getSettings } from '../settings/routes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function quotationPdf(q: any): Promise<Buffer> {
  const s = await getSettings();
  const c = q.customer;

  // Prices are shown with GST included; the tax breakdown is not printed.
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

  const extra: Content[] = salesDocExtensions.flatMap((e) => (e.quotationPdf ? e.quotationPdf(q) : []));
  const lines = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join('\n');

  return renderPdf({
    info: { title: `Quotation ${q.number}` },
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
              { text: 'QUOTATION', fontSize: 14, bold: true, alignment: 'right', color: '#1f4e79' },
              { text: `No: ${q.number}`, alignment: 'right' },
              { text: `Date: ${dateFmt(q.quoteDate)}`, alignment: 'right' },
              { text: `Valid until: ${dateFmt(q.validUntil)}`, alignment: 'right' },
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
