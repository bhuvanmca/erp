import { describe, expect, it } from 'vitest';
import { computeDocument, computeLine, isInterState } from '../src/lib/gst';
import { amountInWordsINR, numberToWordsIN } from '../src/lib/words';
import { panelCount, pmSuryaGharSubsidy, sizeFromMonthlyUnits } from '../src/lib/solar';
import { fyLabel } from '../src/lib/numbering';
import { hasPermission } from '../src/lib/permissions';

describe('GST', () => {
  it('splits CGST/SGST equally within the state', () => {
    const l = computeLine({ description: 'Panel', qty: 6, rate: 15500, gstRate: 5 }, false);
    expect(l.taxable).toBe(93000);
    expect(l.cgst).toBe(2325);
    expect(l.sgst).toBe(2325);
    expect(l.igst).toBe(0);
    expect(l.total).toBe(97650);
  });

  it('charges IGST for inter-state supply', () => {
    const l = computeLine({ description: 'Panel', qty: 6, rate: 15500, gstRate: 5 }, true);
    expect(l.igst).toBe(4650);
    expect(l.cgst + l.sgst).toBe(0);
  });

  it('applies line discount before tax and rounds to paise', () => {
    const l = computeLine({ description: 'Cable', qty: 68.5, rate: 65, discountPct: 10, gstRate: 18 }, false);
    expect(l.taxable).toBe(4007.25); // 68.5 × 65 × 0.9
    expect(l.cgst).toBe(360.65);
    expect(l.sgst).toBe(360.65);
  });

  it('rounds the grand total to the nearest rupee and records the round-off', () => {
    const { totals } = computeDocument(
      [
        { description: 'A', qty: 1, rate: 100.3, gstRate: 18 },
        { description: 'B', qty: 3, rate: 33.33, gstRate: 5 },
      ],
      false,
    );
    expect(totals.taxableTotal).toBe(200.29);
    const raw = totals.taxableTotal + totals.cgstTotal + totals.sgstTotal;
    expect(totals.grandTotal).toBe(Math.round(raw));
    expect(Math.abs(totals.roundOff)).toBeLessThanOrEqual(0.5);
  });

  it('detects inter-state from state codes', () => {
    expect(isInterState('33', '33')).toBe(false);
    expect(isInterState('33', '29')).toBe(true);
  });
});

describe('amount in words (Indian system)', () => {
  it('uses lakh and crore', () => {
    expect(numberToWordsIN(125000)).toBe('One Lakh Twenty Five Thousand');
    expect(numberToWordsIN(10000000)).toBe('One Crore');
    expect(numberToWordsIN(2_15_07_019)).toBe('Two Crore Fifteen Lakh Seven Thousand Nineteen');
  });
  it('includes paise', () => {
    expect(amountInWordsINR(1999.5)).toBe('Rupees One Thousand Nine Hundred Ninety Nine and Fifty Paise Only');
    expect(amountInWordsINR(0)).toBe('Rupees Zero Only');
  });
});

describe('solar sizing', () => {
  it('sizes from monthly units', () => {
    expect(sizeFromMonthlyUnits(360, 4)).toBe(3); // 360 / (30 × 4)
    expect(sizeFromMonthlyUnits(400, 4)).toBe(3.4); // 3.33 → rounded up
    expect(sizeFromMonthlyUnits(0, 4)).toBe(0);
  });
  it('counts panels', () => {
    expect(panelCount(3, 540)).toBe(6); // 5.56 → 6
    expect(panelCount(3.24, 540)).toBe(6);
    expect(panelCount(10, 580)).toBe(18);
  });
  it('computes PM Surya Ghar subsidy slabs', () => {
    expect(pmSuryaGharSubsidy(1, 'RESIDENTIAL', 'ON_GRID')).toBe(30000);
    expect(pmSuryaGharSubsidy(2, 'RESIDENTIAL', 'ON_GRID')).toBe(60000);
    expect(pmSuryaGharSubsidy(2.5, 'RESIDENTIAL', 'ON_GRID')).toBe(69000);
    expect(pmSuryaGharSubsidy(3.24, 'RESIDENTIAL', 'ON_GRID')).toBe(78000);
    expect(pmSuryaGharSubsidy(10, 'RESIDENTIAL', 'ON_GRID')).toBe(78000);
    expect(pmSuryaGharSubsidy(5, 'COMMERCIAL', 'ON_GRID')).toBe(0);
    expect(pmSuryaGharSubsidy(3, 'RESIDENTIAL', 'OFF_GRID')).toBe(0);
  });
});

describe('numbering & permissions', () => {
  it('uses the April–March financial year', () => {
    expect(fyLabel(new Date(2026, 10, 28))).toBe('26-27');
    expect(fyLabel(new Date(2027, 2, 31))).toBe('26-27');
    expect(fyLabel(new Date(2027, 3, 1))).toBe('27-28');
  });
  it('treats * as every permission', () => {
    expect(hasPermission(['*'], 'leads:write')).toBe(true);
    expect(hasPermission(['leads:read'], 'leads:write')).toBe(false);
  });
});
