import { describe, expect, it } from 'vitest';
import { warrantyActive, warrantyEndDate } from '../src/lib/warranty';

const d = (iso: string) => new Date(iso);

describe('warrantyEndDate', () => {
  it('adds whole calendar months and keeps the time of day', () => {
    expect(warrantyEndDate(d('2026-12-06T06:30:00Z'), 12).toISOString()).toBe('2027-12-06T06:30:00.000Z');
    expect(warrantyEndDate(d('2026-04-15T06:30:00Z'), 60).toISOString()).toBe('2031-04-15T06:30:00.000Z');
  });

  it('crosses the year boundary', () => {
    expect(warrantyEndDate(d('2026-11-30T06:30:00Z'), 3).toISOString()).toBe('2027-02-28T06:30:00.000Z');
  });

  it('clamps to the last day of a shorter month', () => {
    expect(warrantyEndDate(d('2027-01-31T06:30:00Z'), 1).toISOString()).toBe('2027-02-28T06:30:00.000Z');
    expect(warrantyEndDate(d('2028-01-31T06:30:00Z'), 1).toISOString()).toBe('2028-02-29T06:30:00.000Z');
    expect(warrantyEndDate(d('2026-08-31T06:30:00Z'), 1).toISOString()).toBe('2026-09-30T06:30:00.000Z');
  });

  it('returns the start date for zero months', () => {
    expect(warrantyEndDate(d('2026-12-06T06:30:00Z'), 0).toISOString()).toBe('2026-12-06T06:30:00.000Z');
  });
});

describe('warrantyActive', () => {
  it('is active up to and including the end date', () => {
    const end = d('2027-12-06T06:30:00Z');
    expect(warrantyActive(end, d('2027-12-06T06:30:00Z'))).toBe(true);
    expect(warrantyActive(end, d('2027-12-07T00:00:00Z'))).toBe(false);
  });
});
