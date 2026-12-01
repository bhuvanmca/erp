import { describe, expect, it } from 'vitest';
import { normalizePhone, phoneSearchDigits } from '../src/lib/phone';
import { inferOutcome, parseLatLng, parseLeadSheet, parseNumber, parseSheetDate, SheetError, tidyCity } from '../src/modules/leads/import';

describe('normalizePhone', () => {
  it('accepts the usual ways of writing an Indian mobile number', () => {
    for (const raw of ['+91 98765 43210', '+91 9876 543 210', '9876543210', '98765-43210', '09876543210', '919876543210', '+91-9876543210', 9876543210])
      expect(normalizePhone(raw)).toBe('+919876543210');
  });
  it('rejects anything that is not 10 digits', () => {
    for (const raw of ['', null, '12345', '+91 98765 4321', '+1 415 555 0100 22', 'call me']) expect(normalizePhone(raw)).toBeNull();
  });
  it('searches phones by digits only', () => {
    expect(phoneSearchDigits('98765 43210')).toBe('9876543210');
    expect(phoneSearchDigits('+91 98765')).toBe('9198765');
    expect(phoneSearchDigits('Erode')).toBeUndefined();
  });
});

describe('sheet cell parsing', () => {
  it('reads dates in the formats people type', () => {
    const d = (v: string | number) => parseSheetDate(v)?.toISOString().slice(0, 10);
    expect(d('2026-11-03')).toBe('2026-11-03');
    expect(d('16.11.2026')).toBe('2026-11-16');
    expect(d('16/11/26')).toBe('2026-11-16');
    expect(d('3 November 2026')).toBe('2026-11-03');
    expect(d('3-Nov-2026')).toBe('2026-11-03');
    expect(d('November 3, 2026')).toBe('2026-11-03');
    expect(d(46329)).toBe('2026-11-03'); // Excel serial day number
    expect(d('31.11.2026')).toBeUndefined();
    expect(d('after diwali')).toBeUndefined();
  });
  it('stores dates at 10:00 India time', () => {
    expect(parseSheetDate('2026-11-03')!.toISOString()).toBe('2026-11-03T04:30:00.000Z');
  });
  it('reads numbers out of text', () => {
    expect(parseNumber('Rs. 2,48,000')).toBe(248000);
    expect(parseNumber('2.1kW')).toBe(2.1);
    expect(parseNumber(4000)).toBe(4000);
    expect(parseNumber('none')).toBeNull();
  });
  it('guesses the call outcome from the note', () => {
    expect(inferOutcome('NOT Answer')).toBe('NOT_ANSWERED');
    expect(inferOutcome('Moblie not reached')).toBe('NOT_REACHABLE');
    expect(inferOutcome('He will call later')).toBe('CALL_BACK');
    expect(inferOutcome('Call tomorrow')).toBe('CALL_BACK');
    expect(inferOutcome('AC Fitting. After call you')).toBe('CALL_BACK');
    expect(inferOutcome('Temporary Service Change permanent Service After I call you')).toBe('CALL_BACK');
    expect(inferOutcome('He will Discussed')).toBe('ANSWERED');
    expect(inferOutcome('Approximate price 248000')).toBe('ANSWERED');
  });
  it('tidies city names and coordinates', () => {
    expect(tidyCity('erode')).toBe('Erode');
    expect(tidyCity('  kallakurichi ')).toBe('Kallakurichi');
    expect(tidyCity('T.code')).toBe('T.code');
    expect(parseLatLng('11.3410, 77.7172')).toEqual({ lat: 11.341, lng: 77.7172 });
    expect(parseLatLng('near bus stand')).toBeNull();
  });
});

// Same layout as the office's "Res - Enquiry" sheet: two header rows, Call 1-3 spanning Date + Status.
const HEADER = [
  'Sl. No', 'Date', 'Connection type', 'Customer Name', 'Mobile number', 'Location', 'Call 1', null, 'Call 2', null, 'Call 3', null,
  'Discussion points', 'Follow up', 'Site visit requirement', 'EB Number', 'EB office', 'Avg Consumed units per year',
  'Averge bill amount in Rs', 'Required KW', 'Reference', 'Quotation', 'Quoted Price', 'Lat & Long',
];
const SUB = [null, null, null, null, null, null, 'Date', 'Status', 'Date', 'Status', 'Date', 'Status'];
const row = (o: Record<number, string | number>) => Array.from({ length: HEADER.length }, (_, i) => o[i] ?? null);

describe('parseLeadSheet', () => {
  const rows = [
    HEADER,
    SUB,
    row({ 0: 39, 1: '2026-11-01', 2: 'Residential', 3: 'Krishnamoorthy', 4: '+91 98765 43210', 5: 'Salem', 6: '2026-11-02', 7: 'He will call later', 8: '2026-11-03', 9: 'Moblie not reached', 10: '2026-11-11', 11: 'We need to visit the location', 12: 'He will call later. NOT Answer 16.11.2026', 13: '2026-12-01', 18: 2000 }),
    row({ 0: 45, 1: '2026-11-03', 2: 'Residential', 3: 'Mekala', 4: '+91 8072 954 433', 5: 'erode', 6: '2026-11-04', 7: 'He will Discussed', 13: '2026-11-25', 15: '04019001218' }),
    row({ 0: 46, 1: '2026-11-04', 2: 'Residential', 4: '+91 90000 11111', 5: 'kallakurichi', 6: '2026-11-04', 7: 'under construction. Three month After', 13: '2027-02-06', 17: 2400 }),
    row({ 0: 47, 1: '2026-11-04', 3: 'Ayyappan', 4: '+91 90000 22222', 5: 'karur', 22: 192000, 20: 'Siva', 23: '10.95, 78.08' }),
    row({ 0: 48, 1: '2026-11-04', 3: 'No Phone' }),
    row({ 0: 49, 1: '2026-11-05', 3: 'Bad', 4: '12345' }),
    row({}),
  ];
  const out = parseLeadSheet(rows, { markLost: false, today: new Date('2026-12-01T00:00:00Z') });

  it('finds the columns by their headers', () => {
    expect(out.columns).toContain('Mobile number');
    expect(out.columns).toContain('Call 3');
    expect(out.leads.map((l) => l.row)).toEqual([3, 4, 5, 6]);
  });

  it('turns Call 1/2/3 into follow-ups with dates and outcomes', () => {
    const l = out.leads[0];
    expect(l.phone).toBe('+919876543210');
    expect(l.enquiryDate.toISOString().slice(0, 10)).toBe('2026-11-01');
    expect(l.followUps.map((f) => [f.contactedAt.toISOString().slice(0, 10), f.outcome])).toEqual([
      ['2026-11-02', 'CALL_BACK'],
      ['2026-11-03', 'NOT_REACHABLE'],
      ['2026-11-11', 'ANSWERED'],
    ]);
    expect(l.nextFollowUpAt!.toISOString().slice(0, 10)).toBe('2026-12-01');
    expect(l.status).toBe('CONTACTED');
    expect(l.meta.solar).toEqual({ avgBill: 2000 });
    expect(l.meta.import).toEqual({ row: 3, slNo: '39' });
  });

  it('keeps EB numbers as text and tidies the city', () => {
    expect(out.leads[1].meta.solar).toEqual({ ebConsumerNo: '04019001218' });
    expect(out.leads[1].city).toBe('Erode');
    expect(out.leads[1].phone).toBe('+918072954433');
  });

  it('allows rows without a name and converts yearly units to monthly', () => {
    expect(out.leads[2].name).toBeNull();
    expect(out.leads[2].meta.solar).toEqual({ monthlyUnits: 200 });
  });

  it('reads quoted price, reference and location', () => {
    const l = out.leads[3];
    expect(l.status).toBe('QUOTED');
    expect(l.expectedValue).toBe(192000);
    expect(l.source).toBe('REFERRAL');
    expect(l.referredBy).toBe('Siva');
    expect(l.meta.solar).toEqual({ lat: 10.95, lng: 78.08 });
  });

  it('reports rows it cannot import and skips blank ones', () => {
    expect(out.errors).toEqual([
      { row: 7, reason: 'No mobile number' },
      { row: 8, reason: 'Mobile number "12345" is not a 10-digit number' },
    ]);
  });

  it('imports the not-interested sheet as lost, with the last call note as the reason', () => {
    const lost = parseLeadSheet(rows.slice(0, 4), { markLost: true });
    expect(lost.leads.map((l) => l.status)).toEqual(['LOST', 'LOST']);
    expect(lost.leads[0].lostReason).toBe('We need to visit the location');
    expect(lost.leads[0].nextFollowUpAt).toBeNull();
  });

  it('explains when the header row is missing', () => {
    expect(() => parseLeadSheet([['foo', 'bar']], { markLost: false })).toThrow(SheetError);
  });
});
