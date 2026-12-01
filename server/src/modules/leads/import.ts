/**
 * Turns the rows of an enquiry spreadsheet (the "Res - Enquiry" / "NOT- INT" sheets the office kept in Excel)
 * into leads with their call history. Pure: no database access, so it can be unit-tested.
 *
 * Columns are found by their header text, not their position, so a sheet with columns added,
 * removed or reordered still imports. "Call 1", "Call 2"… headers span two columns: date, then status.
 */
import type { CallOutcome, CustomerType, LeadStatus } from '@prisma/client';
import { normalizePhone } from '../../lib/phone';

export type Cell = string | number | boolean | null;

type Field =
  | 'slNo' | 'enquiryDate' | 'customerType' | 'name' | 'phone' | 'city' | 'discussion' | 'followUp' | 'siteVisit'
  | 'ebNo' | 'ebOffice' | 'units' | 'avgBill' | 'requiredKw' | 'reference' | 'quotedPrice' | 'quotation' | 'latLng' | 'reason';

export interface ImportedFollowUp {
  contactedAt: Date;
  note: string;
  outcome: CallOutcome | null;
}

export interface ImportedLead {
  row: number; // 1-based row number as Excel shows it
  name: string | null;
  phone: string;
  city: string | null;
  customerType: CustomerType;
  source: 'REFERRAL' | 'PHONE_CALL';
  referredBy: string | null;
  status: LeadStatus;
  lostReason: string | null;
  notes: string | null;
  expectedValue: number | null;
  enquiryDate: Date;
  nextFollowUpAt: Date | null;
  meta: { solar?: Record<string, string | number>; import: { row: number; slNo?: string } };
  followUps: ImportedFollowUp[];
}

export interface ParsedSheet {
  leads: ImportedLead[];
  errors: { row: number; reason: string }[];
  /** Header text of the columns that were understood, for showing the user what was read. */
  columns: string[];
}

export class SheetError extends Error {}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Header text → field. Order matters: the more specific tests come first. */
function headerField(text: string): Field | `call${number}` | null {
  const n = norm(text);
  const call = /^call(\d+)$/.exec(n);
  if (call) return `call${Number(call[1])}`;
  if (n.startsWith('eb') && n.includes('office')) return 'ebOffice';
  if (n.startsWith('eb') || n.includes('consumerno') || n.includes('serviceno')) return 'ebNo';
  if (n.includes('followup')) return 'followUp';
  if (n.includes('sitevisit')) return 'siteVisit';
  if (n.includes('discussion')) return 'discussion';
  if (n.includes('units')) return 'units';
  if (n.includes('bill')) return 'avgBill';
  if (n.includes('kw')) return 'requiredKw';
  if (n.includes('price')) return 'quotedPrice';
  if (n.includes('quotation')) return 'quotation';
  if (n.includes('lat') || n.includes('gps')) return 'latLng';
  if (n.startsWith('ref')) return 'reference';
  if (n.includes('reason') || n.includes('remark')) return 'reason';
  if (n.includes('name')) return 'name';
  if (n.includes('mobile') || n.includes('phone') || n.includes('contact')) return 'phone';
  if (n.includes('connection') || n === 'type' || n === 'customertype') return 'customerType';
  if (['location', 'city', 'place', 'town', 'area', 'village'].includes(n)) return 'city';
  if (n === 'date' || n === 'enquirydate' || n === 'enqdate') return 'enquiryDate';
  if (['slno', 'sno', 'sl', 'serialno'].includes(n)) return 'slNo';
  return null;
}

const text = (v: Cell | undefined): string | null => {
  if (v == null || typeof v === 'boolean') return null;
  const s = String(v).replace(/\s+/g, ' ').trim();
  return s || null;
};

/** First number in a cell: 4000, "Rs. 4,000", "3 kw", "2.1kW" → 4000 / 4000 / 3 / 2.1. */
export function parseNumber(v: Cell | undefined): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = text(v)?.replace(/,/g, '');
  const m = s && /\d+(\.\d+)?/.exec(s);
  return m ? Number(m[0]) : null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** A calendar date at 10:00 India time, so it shows as that day (and a sensible time) in the app. */
function istDate(y: number, m: number, d: number): Date | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, m - 1, d, 4, 30));
  return dt.getUTCDate() === d ? dt : null; // rejects 31 Nov
}

/**
 * Dates as the client sends them ("2026-11-03") or as people type them in text cells:
 * 16.11.2026, 16/11/26, 3 November 2026, 3-Nov-2026. Day comes before month (Indian order).
 * Also Excel serial day numbers, in case a date cell reached the server unconverted.
 */
export function parseSheetDate(v: Cell | undefined): Date | null {
  if (typeof v === 'number') {
    if (v < 20000 || v > 80000) return null;
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
    return istDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  const s = text(v);
  if (!s) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return istDate(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/.exec(s);
  if (m) return istDate(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]+)[\s,-]+(\d{2}|\d{4})$/i.exec(s);
  if (m) {
    const mon = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    return mon >= 0 ? istDate(+m[3], mon + 1, +m[1]) : null;
  }
  m = /^([a-z]+)[\s-]+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i.exec(s);
  if (m) {
    const mon = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    return mon >= 0 ? istDate(+m[3], mon + 1, +m[2]) : null;
  }
  return null;
}

/** Best guess at how a call went, from the free text the caller wrote. */
export function inferOutcome(note: string): CallOutcome {
  const t = note.toLowerCase();
  if (/not\s*(answer|attend|pick|respond)|no\s*(answer|response)|didn'?t\s*(answer|pick)|\brnr\b|ringing|busy/.test(t)) return 'NOT_ANSWERED';
  if (/not\s*reach|unreachable|switch(ed)?\s*off|out\s*of\s*(coverage|service)|not\s*in\s*service|wrong\s*number/.test(t)) return 'NOT_REACHABLE';
  if (/call\s*(you\s*)?(later|back|tomorrow)|\b(will|i|after)\s+(\w+\s+)?call\b/.test(t)) return 'CALL_BACK';
  return 'ANSWERED';
}

/** "erode" → "Erode"; anything with a capital letter is left as typed. */
export function tidyCity(city: string | null | undefined): string | null {
  const s = city?.replace(/\s+/g, ' ').trim();
  if (!s) return null;
  return s === s.toLowerCase() ? s.replace(/(^|[\s.-])([a-z])/g, (_, p: string, c: string) => p + c.toUpperCase()) : s;
}

function customerType(v: string | null): CustomerType {
  const t = (v ?? '').toLowerCase();
  if (t.startsWith('comm')) return 'COMMERCIAL';
  if (t.startsWith('ind')) return 'INDUSTRIAL';
  if (t.startsWith('agri') || t.includes('farm') || t.includes('pump')) return 'AGRICULTURAL';
  if (t.startsWith('inst') || t.includes('school') || t.includes('college') || t.includes('hospital') || t.includes('temple')) return 'INSTITUTIONAL';
  if (t.startsWith('gov')) return 'GOVERNMENT';
  return 'RESIDENTIAL';
}

/** "11.3410, 77.7172" (as copied from Google Maps) → { lat, lng }. */
export function parseLatLng(v: Cell | undefined): { lat: number; lng: number } | null {
  const m = /(-?\d{1,2}\.\d+)\s*[,;/\s]\s*(-?\d{1,3}\.\d+)/.exec(text(v) ?? '');
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

const MAX_ROWS = 5000;

/**
 * @param markLost every row is a customer who said no (the "NOT- INT" sheet): import them as Lost.
 * @param today used when a row has no date at all.
 */
export function parseLeadSheet(rows: Cell[][], opts: { markLost: boolean; today?: Date }): ParsedSheet {
  if (rows.length > MAX_ROWS) throw new SheetError(`The sheet has ${rows.length} rows; import at most ${MAX_ROWS} at a time.`);

  // Header row: the first of the top 10 rows that names a mobile/phone column and a few other known columns.
  let headerIdx = -1;
  let fields: Map<number, Field> = new Map();
  let calls: { n: number; dateCol: number; statusCol: number }[] = [];
  for (let r = 0; r < Math.min(rows.length, 10) && headerIdx < 0; r++) {
    const f = new Map<number, Field>();
    const c: typeof calls = [];
    (rows[r] ?? []).forEach((cell, col) => {
      const h = text(cell);
      const field = h && headerField(h);
      if (!field) return;
      if (field.startsWith('call')) c.push({ n: Number(field.slice(4)), dateCol: col, statusCol: col + 1 });
      else if (![...f.values()].includes(field as Field)) f.set(col, field as Field); // first column wins
    });
    if ([...f.values()].includes('phone') && f.size + c.length >= 3) {
      headerIdx = r;
      fields = f;
      calls = c.sort((a, b) => a.n - b.n);
    }
  }
  if (headerIdx < 0) throw new SheetError('Could not find the header row. The first rows should have column names such as "Mobile number" and "Customer Name".');

  const col = (field: Field) => [...fields.entries()].find(([, f]) => f === field)?.[0];
  const headerRow = rows[headerIdx];
  const columns = [
    ...[...fields.keys()].map((c) => text(headerRow[c])!),
    ...calls.map((c) => text(headerRow[c.dateCol])!),
  ];
  const unitsYearly = (() => {
    const c = col('units');
    return c !== undefined && /year|annual/i.test(text(headerRow[c]) ?? '');
  })();

  // A second header row under "Call 1" etc. with "Date" / "Status" is skipped.
  let start = headerIdx + 1;
  const sub = rows[start] ?? [];
  if (sub.some((v) => /^(date|status)$/i.test(text(v) ?? '')) && !normalizePhone(sub[col('phone')!])) start++;

  const today = opts.today ?? new Date();
  const leads: ImportedLead[] = [];
  const errors: ParsedSheet['errors'] = [];

  for (let r = start; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const get = (field: Field) => {
      const c = col(field);
      return c === undefined ? undefined : row[c];
    };
    const rowNo = r + 1;
    const rawPhone = text(get('phone'));
    const name = text(get('name'));
    if (!rawPhone) {
      // blank line or a row with only a serial number / date → skip silently
      const hasContent = name || text(get('city')) || calls.some((c) => text(row[c.statusCol]));
      if (hasContent) errors.push({ row: rowNo, reason: 'No mobile number' });
      continue;
    }
    const phone = normalizePhone(rawPhone);
    if (!phone) {
      errors.push({ row: rowNo, reason: `Mobile number "${rawPhone}" is not a 10-digit number` });
      continue;
    }

    const followUps: ImportedFollowUp[] = [];
    for (const c of calls) {
      const when = parseSheetDate(row[c.dateCol]);
      const status = text(row[c.statusCol]);
      if (!when && !status) continue;
      followUps.push({ contactedAt: when ?? followUps.at(-1)?.contactedAt ?? today, note: status ?? '', outcome: status ? inferOutcome(status) : null });
    }

    const enquiryDate = parseSheetDate(get('enquiryDate')) ?? followUps[0]?.contactedAt ?? today;
    const discussion = text(get('discussion'));
    const siteVisit = text(get('siteVisit'));
    const quotation = text(get('quotation'));
    const reason = text(get('reason'));
    const reference = text(get('reference'));
    const quotedPrice = parseNumber(get('quotedPrice'));

    const solar: Record<string, string | number> = {};
    const ebNo = text(get('ebNo'));
    if (ebNo) solar.ebConsumerNo = ebNo;
    const ebOffice = text(get('ebOffice'));
    if (ebOffice) solar.ebOffice = ebOffice;
    const units = parseNumber(get('units'));
    if (units) solar.monthlyUnits = Math.round(unitsYearly ? units / 12 : units);
    const bill = parseNumber(get('avgBill'));
    if (bill) solar.avgBill = bill;
    const kw = parseNumber(get('requiredKw'));
    if (kw) solar.requiredKw = kw;
    const ll = parseLatLng(get('latLng'));
    if (ll) Object.assign(solar, ll);

    const lastNote = [...followUps].reverse().find((f) => f.note)?.note;
    let status: LeadStatus = 'NEW';
    if (opts.markLost) status = 'LOST';
    else if (quotedPrice) status = 'QUOTED';
    else if (followUps.some((f) => f.outcome === 'ANSWERED' || f.outcome === 'CALL_BACK')) status = 'CONTACTED';

    const slNo = text(get('slNo'));
    leads.push({
      row: rowNo,
      name,
      phone,
      city: tidyCity(text(get('city'))),
      customerType: customerType(text(get('customerType'))),
      source: reference ? 'REFERRAL' : 'PHONE_CALL',
      referredBy: reference,
      status,
      lostReason: opts.markLost ? (reason ?? lastNote ?? discussion ?? 'Not interested') : null,
      notes: [discussion, siteVisit && `Site visit: ${siteVisit}`, quotation && `Quotation: ${quotation}`, !opts.markLost && reason].filter(Boolean).join('\n') || null,
      expectedValue: quotedPrice,
      enquiryDate,
      nextFollowUpAt: opts.markLost ? null : parseSheetDate(get('followUp')),
      meta: { ...(Object.keys(solar).length ? { solar } : {}), import: { row: rowNo, ...(slNo ? { slNo } : {}) } },
      followUps,
    });
  }
  return { leads, errors, columns };
}
