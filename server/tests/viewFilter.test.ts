import { describe, expect, it } from 'vitest';
import { docWhere, leadWhere, viewFilter } from '../src/lib/viewFilter';

describe('viewFilter', () => {
  it('means everything when nothing is chosen', () => {
    const f = viewFilter({});
    expect(f).toEqual({});
    expect(docWhere(f, 'orderDate')).toEqual({});
    expect(leadWhere(f)).toEqual({});
  });

  it('turns a financial year into 1 April to 1 April', () => {
    const f = viewFilter({ fy: '2025' });
    expect(f.range!.gte).toEqual(new Date(2025, 3, 1));
    expect(f.range!.lt).toEqual(new Date(2026, 3, 1));
  });

  it('filters documents by date field and customer type', () => {
    const f = viewFilter({ fy: '2026', customerType: 'COMMERCIAL' });
    expect(docWhere(f, 'quoteDate')).toEqual({ quoteDate: f.range, customer: { customerType: 'COMMERCIAL' } });
    expect(leadWhere(f)).toEqual({ enquiryDate: f.range, customerType: 'COMMERCIAL' });
  });

  it('rejects a bad year or type', () => {
    expect(() => viewFilter({ fy: 'abc' })).toThrow();
    expect(() => viewFilter({ customerType: 'ALIEN' })).toThrow();
  });
});
